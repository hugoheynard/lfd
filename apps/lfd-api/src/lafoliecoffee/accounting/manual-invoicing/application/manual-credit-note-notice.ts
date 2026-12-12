import { Injectable } from "@nestjs/common";

import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { InvoiceNoticeSendRequestedFact } from "../../domain/events/invoice-notice-send-requested.fact.js";
import {
  InvoiceNoticeHolder,
  SingleInvoiceNoticeSendRequests,
} from "../../domain/ports/invoice-notice-holds.js";
import { ManualInvoiceSettingsReader } from "../domain/ports/manual-invoice-settings.repository.js";

/** L'avoir que l'émission vient d'écrire, et qui l'a émis. */
export interface IssuedManualCreditNote {
  readonly creditNoteId: string;
  readonly legalEntityId: string;
  readonly staffId: string;
  readonly at: Date;
}

/**
 * **L'e-mail « Votre avoir » d'un avoir libre** (`plan-facture-libre.md`,
 * § 2.12 nonies), posé dans la transaction de l'émission de l'avoir.
 *
 * L'avoir est TOUJOURS retenu : la retenue est ce qui le distingue d'un avoir
 * de facture de bons, qui n'envoie rien (aucun fait ne le fait partir). En
 * envoi automatique, la demande d'envoi est posée dans la même transaction,
 * avec le fait `invoice.notice_send_requested` : l'abonné
 * `SendHeldInvoiceNotice` l'envoie après la validation, comme au clic. En
 * envoi manuel, il attend « Envoyer l'avoir ».
 */
@Injectable()
export class ManualCreditNoteNotice {
  constructor(
    private readonly settings: ManualInvoiceSettingsReader,
    private readonly holder: InvoiceNoticeHolder,
    private readonly requests: SingleInvoiceNoticeSendRequests,
    private readonly durable: DurablePublisher,
  ) {}

  async holdOrSend(note: IssuedManualCreditNote): Promise<void> {
    await this.holder.hold({
      invoiceId: note.creditNoteId,
      legalEntityId: note.legalEntityId,
      periodClosesAt: null,
      heldAt: note.at,
    });
    if ((await this.settings.of(note.legalEntityId)).noticeSending !== "automatic") {
      return;
    }
    await this.requests.requestSendOf({
      invoiceId: note.creditNoteId,
      staffUserId: note.staffId,
      at: note.at,
    });
    await this.durable.publish(
      new InvoiceNoticeSendRequestedFact(
        note.creditNoteId,
        `issued:${note.creditNoteId}`,
      ).durableFact(),
    );
  }
}
