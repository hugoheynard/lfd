import type { FolieEventText } from "./programme.js";
import type { FolieEventPurchaseState } from "./refunds.js";

/**
 * La billetterie, vue par l'équipe : les places, les inscrits, les billets
 * offerts et leur bilan, sous `/folie-event/admin` (`plan-e2.md`, § 8.2).
 */

/** Une séance : sa capacité, les places données (inscriptions et offerts), ce qui reste. */
export interface FolieEventSessionSeatsView {
  readonly id: string;
  /** Le début, ISO. */
  readonly startsAt: string;
  readonly capacity: number;
  readonly taken: number;
  /** Jamais sous zéro : une capacité baissée à l'égal des places prises en laisse zéro. */
  readonly remaining: number;
}

/** Un tarif : son quota, les places données, ce qui reste. */
export interface FolieEventTicketTypeSeatsView {
  readonly id: string;
  readonly name: FolieEventText;
  /** `null` : seules les places des séances limitent ce tarif. */
  readonly quota: number | null;
  readonly taken: number;
  /** `null` : sans quota. */
  readonly remaining: number | null;
}

/** **Les places d'un événement**, lues à chaque appel : la jauge du programme, le compte de la billetterie. */
export interface FolieEventSeatsView {
  readonly sessions: readonly FolieEventSessionSeatsView[];
  readonly ticketTypes: readonly FolieEventTicketTypeSeatsView[];
}

/**
 * `registration` : la personne s'est inscrite ; `offer` : l'équipe lui a offert un
 * billet ; `purchase` : elle a payé sa commande.
 */
export type FolieEventGuestKind = "registration" | "offer" | "purchase";

/** `used` : le billet est entré à la porte ; il ne se rend ni ne s'annule plus. */
export type FolieEventTicketState = "valid" | "used" | "cancelled";

/** Qui vient avec un billet, quand ce n'est pas l'acheteur. */
export interface FolieEventTicketAttendee {
  readonly name: string;
  /** `null` : inconnue. */
  readonly email: string | null;
}

/** Un billet, tel qu'il a été émis : la séance et le tarif qu'il imprime. */
export interface FolieEventGuestTicketView {
  readonly id: string;
  /** Le code court, celui qui se dicte à la porte. */
  readonly code: string;
  readonly sessionId: string;
  /** Le début de la séance, ISO, tel que le billet le porte. */
  readonly startsAt: string;
  readonly ticketTypeId: string;
  readonly ticketTypeName: FolieEventText;
  readonly state: FolieEventTicketState;
  /** ISO ; `null` tant qu'il n'est pas annulé. */
  readonly cancelledAt: string | null;
  /** L'heure de sa première entrée, ISO ; `null` s'il n'est pas entré. */
  readonly enteredAt: string | null;
  /** Annulé parce que donné à quelqu'un : un autre billet de la ligne le remplace. */
  readonly given: boolean;
  /** Annulé parce que revendu à un autre client : la place est dans la commande de celui-ci. */
  readonly resold: boolean;
  /** Qui l'a reçu, si la personne de la ligne le lui a donné ; `null` : il est à elle. */
  readonly holder: { readonly name: string; readonly email: string } | null;
  /** Qui vient avec ce billet ; `null` : non attribué. */
  readonly attendee: FolieEventTicketAttendee | null;
}

/** L'argent d'une commande payée. */
export interface FolieEventGuestPurchaseView {
  readonly state: FolieEventPurchaseState;
  readonly totalCents: number;
}

/** Une personne attendue : une inscription ou une commande et ses billets, ou un billet offert. */
export interface FolieEventGuestView {
  readonly kind: FolieEventGuestKind;
  /** L'identifiant de l'inscription, de l'offre ou de la commande. */
  readonly id: string;
  readonly name: string;
  readonly email: string;
  /** Quand elle s'est inscrite, a payé, ou quand on lui a offert le billet, ISO. */
  readonly at: string;
  /** `null` : rien n'a été payé (inscription ou offre). */
  readonly purchase: FolieEventGuestPurchaseView | null;
  readonly tickets: readonly FolieEventGuestTicketView[];
}

/** Une page des inscrits, la plus récente d'abord. */
export interface FolieEventGuestsPageView {
  readonly items: readonly FolieEventGuestView[];
  /** Combien répondent à la recherche, toutes pages confondues. */
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
}

/** Pourquoi l'équipe offre un billet. Des valeurs écrites : elles gardent leur nom. */
export type FolieEventOfferReason = "artist" | "press" | "partner" | "commercial" | "other";

export type FolieEventOfferLanguage = "fr" | "en";

/** Une personne à qui offrir, et combien de billets. */
export interface FolieEventOfferRecipientInput {
  readonly name: string;
  readonly email: string;
  readonly language: FolieEventOfferLanguage;
  readonly count: number;
}

/** Offrir des billets, à une personne ou à une liste (500 au plus), tout ou rien. */
export interface OfferFolieEventTicketsPayload {
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly reason: string;
  readonly note: string;
  readonly recipients: readonly FolieEventOfferRecipientInput[];
}

/** Dire qui vient avec un billet ; `null` retire l'attribution. */
export interface AttributeFolieEventTicketPayload {
  readonly attendee: FolieEventTicketAttendee | null;
  /**
   * Vrai : la MÊME personne, dont on corrige le nom ou l'adresse. Faux : une
   * AUTRE prend le billet, même si elle s'écrit pareil, et ce que le plan de table
   * savait de la précédente (ses allergies) ne vaut plus. Absent : un nom ou une
   * adresse qui change est une autre personne, sinon rien ne bouge.
   */
  readonly samePerson?: boolean | undefined;
}

export interface CancelFolieEventTicketPayload {
  readonly reason: string;
}

/**
 * Rembourser une commande (`plan-e5.md`, § 6.2) : les billets rendus, billet
 * par billet ; vide pour une commande payée sans place, qui se rend entière.
 */
export interface RefundFolieEventPurchasePayload {
  readonly ticketIds: readonly string[];
}

/**
 * Valider en lot des demandes de remboursement d'acheteurs (`plan-e5.md`,
 * § 12.5), celles d'un seul événement.
 */
export interface ValidateFolieEventRefundWishesPayload {
  readonly wishIds: readonly string[];
}

/**
 * Annuler une soirée payante et rembourser ses acheteurs (`plan-e5.md`,
 * § 6.4) : la version de l'événement, le motif, et ce que l'aperçu annonçait
 * — la validation est refusée si la base ne dit plus la même chose.
 */
export interface CancelPaidFolieEventEventPayload {
  readonly version: number;
  readonly reason: string;
  /** Les commandes payées à rembourser, lues sur l'aperçu. */
  readonly purchases: number;
  /** Le montant à rendre, en centimes, lu sur l'aperçu. */
  readonly amountCents: number;
}

export interface SetFolieEventOfferQuotaPayload {
  readonly version: number;
  /** `null` : sans quota. */
  readonly offerQuota: number | null;
  /** Par personne de l'équipe. Absent : sa valeur reste ; `null` : sans limite. */
  readonly offerQuotaPerStaff?: number | null | undefined;
}

/** Les billets émis par une offre, dans l'ordre des personnes. */
export interface FolieEventOfferedTicketsView {
  readonly ticketIds: readonly string[];
}

/** Des billets offerts comptés : combien sont donnés (valides ou entrés), et à quelle valeur. */
export interface FolieEventOfferTally {
  readonly count: number;
  /** La somme de leurs valeurs, en centimes. */
  readonly valueCents: number;
}

export interface FolieEventOfferByReasonView extends FolieEventOfferTally {
  readonly reason: FolieEventOfferReason;
}

export interface FolieEventOfferByStaffView extends FolieEventOfferTally {
  readonly staffUserId: string;
  /** `null` : la fiche n'a pas de nom connu. */
  readonly staffName: string | null;
}

/** **Le bilan des offerts d'un événement**. Un billet entré compte avec les offerts donnés. */
export interface FolieEventOfferReportView {
  /** `null` : sans quota. */
  readonly offerQuota: number | null;
  readonly offered: FolieEventOfferTally;
  /** Les billets offerts puis annulés : ils ne comptent plus au quota. */
  readonly cancelledCount: number;
  readonly byReason: readonly FolieEventOfferByReasonView[];
  readonly byStaff: readonly FolieEventOfferByStaffView[];
}

/** Ouvrir un lien d'invitation (`plan-outils-equipe.md`, § 8) : une place par adresse. */
export interface OpenFolieEventOfferLinkPayload {
  readonly sessionId: string;
  readonly ticketTypeId: string;
  /** Une valeur de `FolieEventOfferReason`. */
  readonly reason: string;
  readonly note: string;
  /** De 1 à 500. */
  readonly maxClaims: number;
  /** Le dernier jour du lien, à Paris, compris. */
  readonly expiresOn: string;
}

export interface FolieEventOfferLinkView {
  readonly id: string;
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly reason: FolieEventOfferReason;
  readonly note: string;
  readonly maxClaims: number;
  /** Les places prises ; un billet rendu ensuite n'en libère pas. */
  readonly claimed: number;
  readonly expiresAt: string;
  /** Le nom de qui l'a créé ; `null` : la fiche n'existe plus. */
  readonly createdBy: string | null;
  readonly createdAt: string;
  readonly closedAt: string | null;
  /** L'adresse à donner ; `null` : fermé, sans le droit d'offrir, ou le site n'est pas configuré. */
  readonly url: string | null;
}
