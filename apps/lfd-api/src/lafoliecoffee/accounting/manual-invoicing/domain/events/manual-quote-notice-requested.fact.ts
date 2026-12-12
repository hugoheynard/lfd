import type { DurableEvent, DurableFact } from "../../../../../platform/outbox/durable-event.js";
import { TechnicalError } from "../../../../../platform/shared/errors/app-error.js";

/** Nom STABLE du fait — clé de routage vers son abonné. */
export const MANUAL_QUOTE_NOTICE_REQUESTED = "manual_quote.notice_requested";

/**
 * **L'e-mail « Votre devis » est demandé** — à l'envoi d'un devis en envoi
 * automatique, ou au clic « Envoyer le devis ». Écrit dans la transaction qui
 * pose `notice_requested_at` ; l'abonné rend et range le PDF puis demande
 * l'e-mail, après la validation. `{ quoteId }`, rien d'autre.
 */
export class ManualQuoteNoticeRequestedFact implements DurableEvent {
  constructor(
    readonly quoteId: string,
    readonly intentKey: string,
  ) {}

  durableFact(): DurableFact {
    return {
      type: MANUAL_QUOTE_NOTICE_REQUESTED,
      key: `${MANUAL_QUOTE_NOTICE_REQUESTED}:${this.quoteId}:${this.intentKey}`,
      payload: { quoteId: this.quoteId },
    };
  }

  /** @throws {ManualQuoteNoticePayloadError} */
  static fromPayload(payload: Readonly<Record<string, unknown>>): { readonly quoteId: string } {
    const quoteId = payload["quoteId"];
    if (typeof quoteId !== "string" || quoteId.length === 0) {
      throw new ManualQuoteNoticePayloadError();
    }
    return { quoteId };
  }
}

/** Un fait illisible : rien n'est envoyé, le message reste dans la boîte d'envoi. */
export class ManualQuoteNoticePayloadError extends TechnicalError {
  constructor() {
    super(
      "accounting.manual_quote.notice_payload_invalid",
      "Le fait « e-mail de devis demandé » est illisible (devis manquant) : aucun e-mail n'est parti. Rejouer le message depuis la carte de santé, ou le signaler à l'équipe technique.",
    );
  }
}
