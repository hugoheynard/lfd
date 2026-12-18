import { InvalidOfferError } from "./offer-errors.js";
import type { OfferLanguage } from "./offer-recipient.js";

/** Pourquoi l'équipe offre un billet. Des valeurs écrites : elles gardent leur nom. */
export const OFFER_REASONS = ["artist", "press", "partner", "commercial", "other"] as const;

export type OfferReason = (typeof OFFER_REASONS)[number];

/** La note d'une offre, en caractères au plus. */
export const MAX_OFFER_NOTE = 500;

export interface TicketOfferSnapshot {
  readonly id: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly reason: OfferReason;
  readonly note: string;
  /** La fiche staff de qui l'a offert. */
  readonly offeredBy: string;
  readonly language: OfferLanguage;
  /** Le prix du tarif à l'émission, même nul, en centimes. */
  readonly valueCents: number;
  readonly offeredAt: Date;
}

/** Le motif, s'il en est un. */
export function offerReason(value: string): OfferReason {
  const found = OFFER_REASONS.find((reason) => reason === value);
  if (found === undefined) {
    throw new InvalidOfferError(
      `Le motif d'un billet offert est l'un de : ${OFFER_REASONS.join(", ")}.`,
    );
  }
  return found;
}

/**
 * **L'offre d'un billet** (`plan-e2.md`, § 5.5) : une par billet. Elle garde
 * le motif, la note, qui l'a offert et la valeur du billet — de quoi tenir
 * le bilan des offerts sans relire le programme. Rien ne s'y change ensuite :
 * un billet offert s'annule, son offre reste.
 */
export class TicketOffer {
  private constructor(private readonly state: TicketOfferSnapshot) {}

  /** @throws {InvalidOfferError} un motif inconnu, une note trop longue, une valeur qui n'est pas un prix. */
  static make(input: TicketOfferSnapshot): TicketOffer {
    const note = input.note.trim();
    if (note.length > MAX_OFFER_NOTE) {
      throw new InvalidOfferError(
        `La note d'un billet offert tient en ${String(MAX_OFFER_NOTE)} caractères au plus.`,
      );
    }
    if (!Number.isSafeInteger(input.valueCents) || input.valueCents < 0) {
      throw new InvalidOfferError(
        "La valeur d'un billet offert est un prix en centimes, même nul.",
      );
    }
    return new TicketOffer({ ...input, reason: offerReason(input.reason), note });
  }

  get id(): string {
    return this.state.id;
  }

  snapshot(): TicketOfferSnapshot {
    return this.state;
  }
}
