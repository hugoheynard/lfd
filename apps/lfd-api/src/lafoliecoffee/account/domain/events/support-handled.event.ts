import type { DurableEvent, DurableFact } from "../../../../platform/outbox/durable-event.js";
import { JourneyFactPayloadError } from "../errors/journey-fact-payload.error.js";
import { journeyPayload } from "./journey-fact-reader.js";

/** Nom STABLE du fait, clé de routage vers `@DurableHandler`. */
export const SUPPORT_HANDLED = "support.handled";

/**
 * Une demande de contact a été **traitée** par le staff. C'est ce qui la sort
 * de la file — et ce qui rouvre au client la possibilité d'en déposer une
 * nouvelle. Fait durable, écrit dans la boîte d'envoi par la transaction qui
 * clôt la demande ; clé `support.handled:<supportRequestId>` : une demande ne
 * se clôt qu'une fois.
 */
export class SupportHandledEvent implements DurableEvent {
  constructor(
    readonly supportRequestId: string,
    /** Société concernée, ou `null` — la demande portait alors sur la personne. */
    readonly companyId: string | null,
    readonly requestedByUserId: string,
    /**
     * Le nom du sujet au moment du fait (lot B du plan des phrases) : celui de
     * la société, sinon celui de la personne — `null` si elle n'en porte pas.
     */
    readonly subjectLabel: string | null,
    /** Instant du traitement (temps métier, issu du `Clock`). */
    readonly handledAt: Date,
  ) {}

  durableFact(): DurableFact {
    return {
      type: SUPPORT_HANDLED,
      key: `${SUPPORT_HANDLED}:${this.supportRequestId}`,
      payload: {
        supportRequestId: this.supportRequestId,
        companyId: this.companyId,
        requestedByUserId: this.requestedByUserId,
        subjectLabel: this.subjectLabel,
        handledAt: this.handledAt.toISOString(),
      },
    };
  }

  /** @throws {JourneyFactPayloadError} une charge hors forme — faute d'émetteur. */
  static fromPayload(payload: Readonly<Record<string, unknown>>): SupportHandledEvent {
    const read = journeyPayload(payload);
    const id = read.text("supportRequestId");
    const companyId = read.optionalText("companyId");
    const userId = read.text("requestedByUserId");
    const label = read.optionalText("subjectLabel");
    const at = read.instant("handledAt");
    if (
      id === null ||
      companyId === undefined ||
      userId === null ||
      label === undefined ||
      at === null
    ) {
      throw new JourneyFactPayloadError(SUPPORT_HANDLED);
    }
    return new SupportHandledEvent(id, companyId, userId, label, at);
  }
}
