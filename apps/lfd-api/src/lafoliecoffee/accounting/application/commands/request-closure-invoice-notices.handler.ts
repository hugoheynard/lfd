import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoiceNoticeSendRequestedFact } from "../../domain/events/invoice-notice-send-requested.fact.js";
import { NoInvoiceNoticeToSendError } from "../../domain/errors/invoice-notice-errors.js";
import { InvoiceNoticeSendRequests } from "../../domain/ports/invoice-notice-holds.js";
import { parsePeriodClosure } from "../../domain/services/invoicing-closures.js";
import { RequestClosureInvoiceNoticesCommand } from "./request-closure-invoice-notices.command.js";

/**
 * Demande l'envoi des e-mails retenus d'une clôture (plan
 * `plan-page-procedure-de-prelevement.md`, § 14.5) : dans UNE transaction,
 * `send_requested_*` posés sur toutes les retenues non envoyées — quel que
 * soit le réglage au moment de leur émission (S4) — et un fait durable
 * `invoice.notice_send_requested` par facture. L'envoi lui-même part après la
 * validation (`SendHeldInvoiceNotice`) : un redémarrage ne le perd pas.
 *
 * Sous la clé d'intention de l'écran, comme le renvoi : un double clic ne
 * redemande rien ; le sceau tombe avec les demandes.
 *
 * @throws {InvalidPeriodClosureError} la clôture n'est pas un instant.
 * @throws {NoInvoiceNoticeToSendError} aucune retenue non envoyée.
 */
@CommandHandler(RequestClosureInvoiceNoticesCommand)
export class RequestClosureInvoiceNoticesHandler implements ICommandHandler<
  RequestClosureInvoiceNoticesCommand,
  void
> {
  constructor(
    private readonly requests: InvoiceNoticeSendRequests,
    private readonly durable: DurablePublisher,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RequestClosureInvoiceNoticesCommand): Promise<void> {
    const periodClosesAt = parsePeriodClosure(command.periodClosesAt);
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "accounting.request-closure-invoice-notices",
        subject: intentSubject(command.legalEntityId, periodClosesAt.toISOString()),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const invoiceIds = await this.requests.requestSend({
            legalEntityId: command.legalEntityId,
            periodClosesAt,
            staffUserId: command.staffUserId,
            at: this.clock.now(),
          });
          if (invoiceIds.length === 0) {
            throw new NoInvoiceNoticeToSendError();
          }
          for (const invoiceId of invoiceIds) {
            await this.durable.publish(
              new InvoiceNoticeSendRequestedFact(invoiceId, command.intentKey).durableFact(),
            );
          }
          await seal(undefined);
        }),
    );
  }
}
