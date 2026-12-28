import { MAX_OFFER_NOTE, offerReason, type OfferReason } from "../../offers/domain/ticket-offer.js";
import { InvalidOfferLinkError, InvitationOverError } from "./invitation-errors.js";

export const MAX_LINK_CLAIMS = 500;

export interface OfferLinkSnapshot {
  readonly id: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly reason: OfferReason;
  readonly note: string;
  /** Combien de places il donne, une par adresse. */
  readonly maxClaims: number;
  readonly expiresAt: Date;
  /** La fiche staff de qui l'a créé : ses places comptent dans sa part. */
  readonly createdBy: string;
  readonly createdAt: Date;
  /** `null` : l'équipe ne l'a pas fermé. */
  readonly closedAt: Date | null;
}

/**
 * **Un lien d'invitation** (`documentation/folie-event/plan-outils-equipe.md`,
 * § 8) : une place offerte par adresse, jusqu'à un maximum et une date. Rien n'en
 * change ensuite : il se ferme, et les billets déjà pris restent.
 */
export class OfferLink {
  private constructor(private state: OfferLinkSnapshot) {}

  /** @throws {InvalidOfferLinkError} un nombre de places hors bornes, une fin passée, une note trop longue. */
  static open(
    input: Omit<OfferLinkSnapshot, "closedAt" | "reason"> & { readonly reason: string },
  ): OfferLink {
    const { maxClaims, expiresAt, createdAt } = input;
    const note = input.note.trim();
    if (!Number.isInteger(maxClaims) || maxClaims < 1 || maxClaims > MAX_LINK_CLAIMS) {
      throw new InvalidOfferLinkError(
        `Un lien donne de 1 à ${String(MAX_LINK_CLAIMS)} places : corrigez leur nombre.`,
      );
    }
    if (expiresAt <= createdAt) {
      throw new InvalidOfferLinkError(
        "Le dernier jour du lien est déjà passé : choisissez aujourd'hui ou plus tard.",
      );
    }
    if (note.length > MAX_OFFER_NOTE) {
      throw new InvalidOfferLinkError(
        `La note d'un lien tient en ${String(MAX_OFFER_NOTE)} caractères au plus.`,
      );
    }
    return new OfferLink({ ...input, note, reason: offerReason(input.reason), closedAt: null });
  }

  static rehydrate(snapshot: OfferLinkSnapshot): OfferLink {
    return new OfferLink(snapshot);
  }

  /**
   * Il reste une place à prendre. Se juge AVANT l'adresse de qui demande : le
   * refus est le même pour tous, et ne dit pas qui a déjà la sienne.
   */
  isOpen(claimed: number, sessionStartsAt: Date, at: Date): boolean {
    const { closedAt, expiresAt, maxClaims } = this.state;
    return closedAt === null && at < expiresAt && at < sessionStartsAt && claimed < maxClaims;
  }

  /** @throws {InvitationOverError} fermé, fini, plein, ou la séance a commencé. */
  assertOpen(claimed: number, sessionStartsAt: Date, at: Date): void {
    if (!this.isOpen(claimed, sessionStartsAt, at)) {
      throw new InvitationOverError();
    }
  }

  /** `false` : il l'était déjà. */
  close(at: Date): boolean {
    if (this.state.closedAt !== null) {
      return false;
    }
    this.state = { ...this.state, closedAt: at };
    return true;
  }

  snapshot(): OfferLinkSnapshot {
    return this.state;
  }
}
