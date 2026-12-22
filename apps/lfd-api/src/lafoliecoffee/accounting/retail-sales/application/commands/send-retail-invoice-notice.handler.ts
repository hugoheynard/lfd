import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import type { Invoice } from "../../../../../invoicing/channels/body/index.js";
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
import {
  RetailInvoiceAlreadySentError,
  RetailInvoiceNoRecipientError,
  RetailInvoiceNotFoundError,
} from "../../domain/errors/retail-invoice-errors.js";
import { RetailInvoiceEligibility } from "../services/retail-invoice-eligibility.js";
import { SendRetailInvoiceNoticeCommand } from "./send-retail-invoice-notice.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const SEND_GESTURE = "accounting.send-retail-invoice-notice";

/**
 * **« Envoyer »** la facture d'un particulier : le chemin de toute facture
 * retenue. La demande posée sur la retenue et le fait durable
 * `invoice.notice_send_requested` s'écrivent ensemble ; `SendHeldInvoiceNotice`
 * envoie après la validation, PDF joint.
 *
 * @throws {RetailSaleOrderNotFoundError}
 * @throws {RetailInvoiceNotFoundError}
 * @throws {RetailInvoiceNoRecipientError}
 * @throws {RetailInvoiceAlreadySentError}
 */
@CommandHandler(SendRetailInvoiceNoticeCommand)
export class SendRetailInvoiceNoticeHandler implements ICommandHandler<
  SendRetailInvoiceNoticeCommand,
  void
> {
  constructor(
    private readonly eligibility: RetailInvoiceEligibility,
    private readonly addressees: InvoiceNoticeAddressees,
    private readonly requests: SingleInvoiceNoticeSendRequests,
    private readonly durable: DurablePublisher,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: SendRetailInvoiceNoticeCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: SEND_GESTURE,
        subject: intentSubject(command.orderId),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.send(command, seal),
    );
  }

  private async send(
    command: SendRetailInvoiceNoticeCommand,
    seal: (result: void) => Promise<void>,
  ): Promise<void> {
    const invoice = await this.invoiceOf(command.orderId);
    if ((await this.addressees.of(invoice, [])).length === 0) {
      throw new RetailInvoiceNoRecipientError(invoice.number);
    }
    await this.uow.run(async () => {
      const requested = await this.requests.requestSendOf({
        invoiceId: invoice.id,
        staffUserId: command.staffId,
        at: this.clock.now(),
      });
      if (!requested) {
        throw new RetailInvoiceAlreadySentError(invoice.number);
      }
      await this.durable.publish(
        new InvoiceNoticeSendRequestedFact(invoice.id, command.intentKey).durableFact(),
      );
      await seal(undefined);
    });
  }

  private async invoiceOf(orderId: string): Promise<Invoice> {
    const standing = await this.eligibility.of(orderId);
    if (standing.kind !== "issued") {
      throw new RetailInvoiceNotFoundError(orderId);
    }
    return standing.invoice;
  }
}
