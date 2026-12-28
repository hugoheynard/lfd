import type { SeatingVisit } from "./seating-visit.js";

export type GuestCelebrationKind = "birthday" | "wedding" | "other";

export interface GuestCelebration {
  readonly kind: GuestCelebrationKind;
  readonly note: string;
  /** Qui est fêté ; `null` : non précisé. */
  readonly guestRef: string | null;
  readonly surprise: boolean;
}

/** Jusqu'à quand le client change seul ses réponses. */
export interface OnlineWindow {
  readonly open: boolean;
  readonly closesAt: Date;
}

/** Ce qu'une réservation lit de sa table. Ni une place, ni un numéro : l'équipe peut encore changer. */
export interface BookingTable extends OnlineWindow {
  readonly servesMeal: boolean;
  /** Un repas est servi, et les convives peuvent répondre en ligne. */
  readonly answersOpen: boolean;
  /** `null` : jamais demandé. */
  readonly code: string | null;
  readonly partySize: number | null;
  readonly request: "none" | "pending" | "declined";
  readonly guests: readonly {
    readonly ref: string;
    readonly name: string | null;
    /** 🔴 S'il a répondu, jamais quoi. */
    readonly answered: boolean;
  }[];
  /** Surprise comprise : à ne jamais montrer à un convive. */
  readonly celebration: GuestCelebration | null;
}

/** La liste à cocher et le texte d'accord. */
export interface GuestAllergyOptions {
  readonly categories: readonly {
    readonly key: string;
    readonly label: string;
    readonly entries: readonly { readonly code: string; readonly label: string }[];
  }[];
  readonly consentText: string;
  readonly consentVersion: string;
}

/** Ce qu'un convive lit de sa place. 🔴 Aucune célébration : ce pourrait être sa surprise. */
export interface GuestTable extends OnlineWindow {
  /** 🔴 Quand il a répondu, jamais quoi ; `null` : pas encore. */
  readonly answeredAt: Date | null;
  /** `null` : pas de repas, pas à table, ou les réponses en ligne ne sont pas ouvertes. */
  readonly allergyOptions: GuestAllergyOptions | null;
}

/** **Ce qu'un client lit du plan de table.** */
export abstract class SeatingTableReader {
  /** `null` : pas de plan, ou aucun convive de cette réservation n'est à table. */
  abstract ofBooking(visit: SeatingVisit, bookingRef: string): Promise<BookingTable | null>;

  /** `null` : le sujet n'a pas de plan. */
  abstract ofGuest(visit: SeatingVisit, guestRef: string): Promise<GuestTable | null>;

  /** `null` : le sujet n'a pas de plan, donc pas de date limite. */
  abstract windowOf(visit: SeatingVisit): Promise<OnlineWindow | null>;
}
