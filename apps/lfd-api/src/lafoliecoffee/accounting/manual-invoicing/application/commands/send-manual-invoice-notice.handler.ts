import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { COMPANY_BUYER_KIND, type Invoice } from "../../../../../invoicing/channels/body/index.js";
import { InvoiceById, invoiceOfRecord } from "../../../../../invoicing/channels/readings/index.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { DurablePublisher } from "../../../../../platform/outbox/durable-publisher.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { InvoiceNoticeAddressees } from "../../../application/services/invoice-notice-addressees.js";
import { InvoiceNoticeSendRequestedFact } from "../../../domain/events/invoice-notice-send-requested.fact.js";
import { SingleInvoiceNoticeSendRequests } from "../../../domain/ports/invoice-notice-holds.js";
import { ManualInvoiceNotFoundError } from "../../domain/errors/manual-invoice-issuance-errors.js";
import {
  ManualInvoiceNoticeNoRecipientError,
  ManualInvoiceNoticeNotHeldError,
} from "../../domain/errors/manual-invoice-notice-errors.js";
import { ManualInvoiceActivitiesReader } from "../../domain/ports/manual-invoice-activities.js";
import { SendManualInvoiceNoticeCommand } from "./send-manual-invoice-notice.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const SEND_NOTICE_GESTURE = "accounting.manual-invoice.send-notice";

/** `380` : une facture (UNTDID 1001). */
const INVOICE_TYPE = "380";

/**
 * **« Envoyer la facture »** d'une facture libre retenue
 * (`plan-facture-libre.md`, § 2.12 nonies). Le même chemin que « Envoyer aux
 * clients » d'une clôture : dans UNE transaction, la demande posée sur la
 * retenue (`send_requested_*`, conditionnée à `sent_at IS NULL`) et le fait
 * durable `invoice.notice_send_requested`, avec le sceau de l'intention.
 * L'abonné `SendHeldInvoiceNotice` envoie après la validation, PDF joint, et
 * journalise `invoice.notice_sent`.
 *
 * Personne à qui l'envoyer se refuse AVANT d'écrire : la retenue reste, et le
 * détail dit pourquoi.
 *
 * @throws {ManualInvoiceNotFoundError} pas une facture libre (une pièce de bons, un avoir).
 * @throws {ManualInvoiceNoticeNoRecipientError} un ponctuel sans adresse, un client sans contact.
 * @throws {ManualInvoiceNoticeNotHeldError} déjà envoyée, ou émise en envoi automatique.
 */
@CommandHandler(SendManualInvoiceNoticeCommand)
export class SendManualInvoiceNoticeHandler implements ICommandHandler<
  SendManualInvoiceNoticeCommand,
  void
> {
  constructor(
    private readonly activities: ManualInvoiceActivitiesReader,
    private readonly invoices: InvoiceById,
    private readonly addressees: InvoiceNoticeAddressees,
    private readonly requests: SingleInvoiceNoticeSendRequests,
    private readonly durable: DurablePublisher,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: SendManualInvoiceNoticeCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: SEND_NOTICE_GESTURE,
        subject: intentSubject(command.invoiceId),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.send(command, seal),
    );
  }

  private async send(
    command: SendManualInvoiceNoticeCommand,
    seal: (result: void) => Promise<void>,
  ): Promise<void> {
    const invoice = await this.manualInvoice(command.invoiceId);
    const number = invoice.toState().number;
    if ((await this.addressees.of(invoice, [])).length === 0) {
      throw new ManualInvoiceNoticeNoRecipientError(
        number,
        invoice.toState().buyerKind !== COMPANY_BUYER_KIND,
      );
    }
    await this.uow.run(async () => {
      const requested = await this.requests.requestSendOf({
        invoiceId: invoice.id,
        staffUserId: command.staffUserId,
        at: this.clock.now(),
      });
      if (!requested) {
        throw new ManualInvoiceNoticeNotHeldError(number);
      }
      await this.durable.publish(
        new InvoiceNoticeSendRequestedFact(invoice.id, command.intentKey).durableFact(),
      );
      await seal(undefined);
    });
  }

  /** Une facture (380) inscrite à `manual_invoice` ; sinon le 404 d'une pièce inconnue. */
  private async manualInvoice(invoiceId: string): Promise<Invoice> {
    const activity = (await this.activities.activitiesOf([invoiceId])).get(invoiceId);
    const record = activity === undefined ? null : await this.invoices.byId(invoiceId);
    const invoice = await invoiceOfRecord(record);
    if (record === null || invoice === null || record.type !== INVOICE_TYPE) {
      throw new ManualInvoiceNotFoundError(invoiceId);
    }
    return invoice;
  }
}
