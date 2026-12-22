import type { DurableEvent, DurableFact } from "../../../../platform/outbox/durable-event.js";
import { JourneyFactPayloadError } from "../errors/journey-fact-payload.error.js";
import { journeyPayload } from "./journey-fact-reader.js";

/** Nom STABLE du fait, clé de routage vers `@DurableHandler`. */
export const SUPPORT_REQUESTED = "support.requested";

/**
 * Un client **demande à être contacté** par l'équipe commerciale (chemin non
 * daté — rappel au plus vite ou e-mail). Fait durable, écrit dans la boîte
 * d'envoi par la transaction qui dépose la demande ; clé
 * `support.requested:<supportRequestId>` : une demande ne se dépose qu'une fois.
 */
export class SupportRequestedEvent implements DurableEvent {
  constructor(
    readonly supportRequestId: string,
    /** Société concernée, ou `null` — la demande porte alors sur la personne. */
    readonly companyId: string | null,
    readonly requestedByUserId: string,
    /**
     * Le nom du sujet au moment du fait (lot B du plan des phrases) : celui de
     * la société, sinon celui de la personne — `null` si elle n'en porte pas.
     */
    readonly subjectLabel: string | null,
    readonly channel: string,
    /** Instant de la demande (temps métier, issu du `Clock`). */
    readonly requestedAt: Date,
  ) {}

  durableFact(): DurableFact {
    return {
      type: SUPPORT_REQUESTED,
      key: `${SUPPORT_REQUESTED}:${this.supportRequestId}`,
      payload: {
        supportRequestId: this.supportRequestId,
        companyId: this.companyId,
        requestedByUserId: this.requestedByUserId,
        subjectLabel: this.subjectLabel,
        channel: this.channel,
        requestedAt: this.requestedAt.toISOString(),
      },
    };
  }

  /** @throws {JourneyFactPayloadError} une charge hors forme — faute d'émetteur. */
  static fromPayload(payload: Readonly<Record<string, unknown>>): SupportRequestedEvent {
    const read = journeyPayload(payload);
    const id = read.text("supportRequestId");
    const companyId = read.optionalText("companyId");
    const userId = read.text("requestedByUserId");
    const label = read.optionalText("subjectLabel");
    const channel = read.text("channel");
    const at = read.instant("requestedAt");
    if (
      id === null ||
      companyId === undefined ||
      userId === null ||
      label === undefined ||
      channel === null ||
      at === null
    ) {
      throw new JourneyFactPayloadError(SUPPORT_REQUESTED);
    }
    return new SupportRequestedEvent(id, companyId, userId, label, channel, at);
  }
}
