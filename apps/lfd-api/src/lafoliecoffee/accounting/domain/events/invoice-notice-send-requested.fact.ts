import type { DurableEvent, DurableFact } from "../../../../platform/outbox/durable-event.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/** Nom STABLE du fait — clé de routage vers son abonné. */
export const INVOICE_NOTICE_SEND_REQUESTED = "invoice.notice_send_requested";

/**
 * **L'envoi d'une facture retenue est demandé** — « Envoyer aux clients »
 * (plan `plan-page-procedure-de-prelevement.md`, § 14.5), écrit dans la
 * transaction qui pose `send_requested_*`. `{ invoiceId }`, rien d'autre :
 * l'abonné relit la facture et sa retenue. Clé
 * `invoice.notice_send_requested:<invoiceId>:<intention>` : un nouveau clic
 * (une demande perdue, redemandée) porte une intention neuve et repart ; le
 * même clic rejoué ne s'écrit qu'une fois.
 */
export class InvoiceNoticeSendRequestedFact implements DurableEvent {
  constructor(
    readonly invoiceId: string,
    /** La clé d'intention du clic : elle distingue deux demandes de la même facture. */
    readonly intentKey: string,
  ) {}

  durableFact(): DurableFact {
    return {
      type: INVOICE_NOTICE_SEND_REQUESTED,
      key: `${INVOICE_NOTICE_SEND_REQUESTED}:${this.invoiceId}:${this.intentKey}`,
      payload: { invoiceId: this.invoiceId },
    };
  }

  /** @throws {InvoiceNoticeSendRequestedPayloadError} */
  static fromPayload(payload: Readonly<Record<string, unknown>>): { readonly invoiceId: string } {
    const invoiceId = payload["invoiceId"];
    if (typeof invoiceId !== "string" || invoiceId.length === 0) {
      throw new InvoiceNoticeSendRequestedPayloadError();
    }
    return { invoiceId };
  }
}

/** Un fait illisible : rien n'est envoyé, le message reste dans la boîte d'envoi. */
export class InvoiceNoticeSendRequestedPayloadError extends TechnicalError {
  constructor() {
    super(
      "accounting.invoice.notice_send_requested_payload_invalid",
      "Le fait « envoi de facture demandé » est illisible (facture manquante) : aucun e-mail n'est parti, et la facture reste « à envoyer » dans l'onglet Factures. Corriger l'émetteur puis rejouer le message depuis la carte de santé, ou cliquer de nouveau « Envoyer aux clients ».",
    );
  }
}
