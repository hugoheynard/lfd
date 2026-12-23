import type { Languages, Localized } from "../../../../platform/i18n/localized-text.js";

/**
 * Les langues d'un texte copié sur un billet : celles des textes publics du
 * programme, recopiées ici parce que la billetterie n'entre pas chez lui
 * ailleurs que par sa porte. Le français fait foi.
 */
export const TICKET_LANGUAGES: Languages<"fr", "fr" | "en"> = { source: "fr", all: ["fr", "en"] };

export type TicketText = Localized<"fr", "fr" | "en">;

/** `valid → used` à la porte, `valid → cancelled` ; un billet entré ne s'annule plus. */
export type TicketState = "valid" | "used" | "cancelled";

/**
 * Ce que l'entrée d'un billet dit à la porte (`plan-e3.md`, § 2) :
 * `admitted`, sa première entrée ; `duplicate`, il était déjà entré ;
 * `cancelled`, il était annulé et le téléphone ne le savait pas.
 */
export type TicketEntryOutcome = "admitted" | "duplicate" | "cancelled";

/**
 * `free` : un billet gratuit pris par une inscription ; `invitation` : offert
 * par l'équipe ; `paid` : émis par une commande payée (`plan-e4.md`, § 5.4).
 */
export type TicketMention = "free" | "invitation" | "paid";

/**
 * Pourquoi un billet a été annulé : rendu par qui le tient, annulé par
 * l'équipe, avec sa soirée, remboursé (`plan-e5.md`, § 6.2 : un billet
 * remboursé est un billet annulé), ou reporté — réémis à la nouvelle séance
 * par un billet neuf qui le désigne (§ 6.3) —, ou donné à quelqu'un, dont le
 * billet neuf le désigne aussi (`plan-e6.md`, § 5), ou revendu : quelqu'un d'autre
 * a payé sa place (§ 6.4). Des valeurs écrites : elles
 * gardent leur nom.
 *
 * Aucune contrainte SQL ne borne ces valeurs : le relecteur (`ticket.mapper.ts`)
 * est la seule garde.
 */
export type TicketCancellationReason =
  | "returned_by_holder"
  | "cancelled_by_team"
  | "event_cancelled"
  | "refunded"
  | "rescheduled"
  | "transferred"
  | "resold";

/** Le motif que l'équipe écrit en annulant un billet, en caractères au plus. */
export const MAX_CANCELLATION_NOTE = 500;

/**
 * **Ce que le billet doit dire**, copié à son émission (`plan-e2.md`, § 5.6) :
 * la société, le spectacle et sa séance, le lieu, la catégorie, le prix ou la
 * gratuité. Corriger la fiche ensuite ne change pas un billet émis.
 */
export interface TicketPrint {
  readonly legalEntityName: string;
  readonly eventTitle: TicketText;
  readonly startsAt: Date;
  readonly venueName: string | null;
  readonly ticketTypeName: TicketText;
  readonly priceCents: number;
  /**
   * Le taux de TVA imprimé (`5.5`), figé avec le prix ; absent ou `null` sur
   * un billet gratuit, et sur les billets émis avant la vente payante.
   */
  readonly vatRatePercent?: number | null;
  readonly mention: TicketMention;
}

export interface TicketSnapshot {
  readonly id: string;
  readonly code: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  readonly ticketTypeId: string;
  /**
   * L'inscription qui l'a émis, l'offre ou la commande : une seule des trois —
   * sauf un billet réémis d'une offre, qui ne porte pas l'offre (`offer_id` est
   * unique : une offre, un billet) mais son offre racine, `reissuedOfferId`.
   */
  readonly registrationId: string | null;
  readonly offerId: string | null;
  readonly purchaseId: string | null;
  /**
   * Le billet dont il est la réémission, à la nouvelle date d'un report
   * (`plan-e5.md`, § 6.3) ; `null` : un billet d'origine.
   */
  readonly reissuedFrom: string | null;
  /** L'offre racine d'un billet offert réémis ; `null` sur tout autre billet. */
  readonly reissuedOfferId: string | null;
  /**
   * La cession acceptée qui l'a donné à son porteur ; `null` : il est à qui l'a
   * pris. L'origine ne change pas : l'argent reste à la commande.
   */
  readonly transferId: string | null;
  readonly holderName: string;
  readonly holderEmail: string;
  /** Qui vient avec ce billet ; `null` : non attribué, il est « invité de » l'acheteur. */
  readonly attendeeName: string | null;
  readonly attendeeEmail: string | null;
  /**
   * Avance quand une AUTRE personne prend le billet, jamais quand on corrige un
   * nom : deux « Marie » sont deux personnes, et un nom ne le dit pas.
   */
  readonly attendeeRev: number;
  /**
   * Le numéro du lien de convive qui s'ouvre. Il avance quand on refait le lien, et
   * avec `attendeeRev` : la personne partie ne répond plus pour la nouvelle.
   */
  readonly guestLinkRev: number;
  readonly print: TicketPrint;
  readonly state: TicketState;
  readonly issuedAt: Date;
  readonly cancelledAt: Date | null;
  readonly cancellationReason: TicketCancellationReason | null;
  /** Le motif écrit par l'équipe, seulement quand elle l'a annulé. */
  readonly cancellationNote: string | null;
  /** L'heure du serveur à sa première entrée, et le passage qui l'a faite : seulement s'il est entré. */
  readonly firstEntryAt: Date | null;
  readonly firstEntryPassage: string | null;
}

type IssuedInput = Omit<
  TicketSnapshot,
  | "state"
  | "attendeeName"
  | "attendeeEmail"
  | "attendeeRev"
  | "guestLinkRev"
  | "cancelledAt"
  | "cancellationReason"
  | "cancellationNote"
  | "registrationId"
  | "offerId"
  | "purchaseId"
  | "reissuedFrom"
  | "reissuedOfferId"
  | "transferId"
  | "firstEntryAt"
  | "firstEntryPassage"
>;

export type RegisteredTicketInput = IssuedInput & { readonly registrationId: string };

export type OfferedTicketInput = IssuedInput & { readonly offerId: string };

export type PurchasedTicketInput = IssuedInput & { readonly purchaseId: string };

/** À qui naît le billet donné : son nom, son adresse, et la cession qui le lui donne. */
export interface TransferTarget {
  readonly id: string;
  readonly code: string;
  readonly transferId: string;
  readonly recipient: { readonly name: string; readonly email: string };
}

/** Où naît le billet réémis d'un report : la nouvelle séance, son heure et son lieu imprimés. */
export interface ReissueTarget {
  readonly id: string;
  readonly code: string;
  readonly sessionId: string;
  readonly startsAt: Date;
  readonly venueName: string | null;
}
