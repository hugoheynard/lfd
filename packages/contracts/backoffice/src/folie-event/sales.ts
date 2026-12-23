import type { FolieEventMoment } from "./programme.js";

/**
 * Les réglages de vente d'un événement, sous `/folie-event/admin/events/:id`
 * (`plan-e4.md`, § 14) : comment il se paie, l'échelle de ses prix, la recette
 * si tout se vend, ses codes promo et le parcours de ses acheteurs.
 */

/** Des valeurs écrites : elles gardent leur nom. Le virement n'est pas ouvert à la publication. */
export type FolieEventPaymentMethod = "card" | "transfer";

/** Un paiement arrivé trop tard, sans place : remboursé, ou servi en dépassant la jauge. */
export type FolieEventLatePaymentPolicy = "refund" | "overbook";

/** Comment l'événement se paie. */
export interface FolieEventPaymentSettings {
  /** En pourcentage, `5.5` ; `null` : chaque tarif payant porte le sien. */
  readonly vatRatePercent: number | null;
  /** Combien de minutes une sélection garde ses places. */
  readonly holdMinutes: number;
  readonly latePaymentPolicy: FolieEventLatePaymentPolicy;
  readonly paymentMethods: readonly FolieEventPaymentMethod[];
  /** Le compte qui encaisse par carte, par son nom ; `null` : pas encore choisi. */
  readonly cardAccount: string | null;
}

export interface SetFolieEventPaymentPayload extends FolieEventPaymentSettings {
  readonly version: number;
}

/** Les comptes de carte prêts à encaisser pour la société de l'événement. */
export interface FolieEventCardAccountsView {
  readonly accounts: readonly string[];
}

/** Une marche de l'échelle : un rang de billet ou une date, jamais les deux. */
export interface FolieEventPriceStepView {
  readonly id: string;
  /** Le rang du premier billet à ce prix, toutes séances confondues. */
  readonly fromRank: number | null;
  /** À l'heure de Paris, à la minute. */
  readonly fromAt: FolieEventMoment | null;
  readonly priceCents: number;
  /** Posée à la main, en pleine vente : elle l'emporte sur les marches écrites d'avance. */
  readonly byHand: boolean;
}

export interface FolieEventPriceStepInput {
  /** Absent : une marche neuve. */
  readonly id?: string | undefined;
  readonly fromRank: number | null;
  readonly fromAt: FolieEventMoment | null;
  readonly priceCents: number;
}

export interface SetFolieEventPriceStepsPayload {
  readonly version: number;
  /** Les marches écrites d'avance, dans l'ordre ; celle qui manque est retirée. */
  readonly steps: readonly FolieEventPriceStepInput[];
  /** Un nouveau prix à la main, dès maintenant ; `null` : aucun. */
  readonly manualPriceCents: number | null;
  /** Retire le prix posé à la main : l'échelle écrite d'avance reprend. Absent : il reste. */
  readonly backToLadder?: boolean | undefined;
}

/** Ce qui manque pour publier maintenant, en gestes à faire ; vide : rien ne manque. */
export interface FolieEventPublicationGapsView {
  readonly missing: readonly string[];
}

/** Des places consécutives au même prix. */
export interface FolieEventRevenueSliceView {
  readonly count: number;
  readonly priceCents: number;
  /** `base`, `step:<id>` ou `manual:<id>`. */
  readonly rule: string;
}

export interface FolieEventTicketTypeRevenueView {
  readonly id: string;
  readonly name: string;
  readonly seats: number;
  /** Le taux qui s'applique ; `null` : aucun n'est posé. */
  readonly vatRatePercent: number | null;
  readonly revenueCents: number;
  readonly slices: readonly FolieEventRevenueSliceView[];
}

/** **La recette si tout se vend**, au prix que donne l'échelle à cet instant. */
export interface FolieEventRevenueSimulationView {
  /** L'instant auquel l'échelle a été lue. */
  readonly at: string;
  readonly revenueCents: number;
  readonly ticketTypes: readonly FolieEventTicketTypeRevenueView[];
}

/** Ce que l'équipe règle d'un code promo : tout sauf ses lettres. */
export interface FolieEventPromoTerms {
  /** De 1 à 99 ; `null` si la remise est en euros. */
  readonly percentOff: number | null;
  readonly amountOffCents: number | null;
  readonly ticketTypeIds: readonly string[];
  /** `null` : sans maximum. */
  readonly maxUses: number | null;
  /** Un instant ISO ; `null` : dès maintenant. */
  readonly validFrom: string | null;
  /** Un instant ISO, exclu ; `null` : sans fin. */
  readonly validUntil: string | null;
}

export interface DeclareFolieEventPromoCodePayload extends FolieEventPromoTerms {
  readonly code: string;
}

export type ReviseFolieEventPromoCodePayload = FolieEventPromoTerms;

/** Un code promo tel que l'équipe le relit. */
export interface FolieEventPromoCodeView extends FolieEventPromoTerms {
  readonly id: string;
  readonly code: string;
  /** Utilisations en cours ou payées. */
  readonly used: number;
  /** Utilisations reprises AU-DELÀ du maximum par un paiement arrivé après la fin du délai. */
  readonly overused: number;
  readonly createdAt: string;
  readonly archivedAt: string | null;
}

/** Une étape du parcours d'achat. Des valeurs écrites : elles gardent leur nom. */
export type FolieEventFunnelStep =
  "viewed" | "selected" | "held" | "paying" | "paid" | "expired" | "failed";

/** Le total d'une étape, toutes séances et tous jours confondus. */
export interface FolieEventFunnelTotalView {
  readonly step: FolieEventFunnelStep;
  readonly count: number;
}

/** Un compteur : une séance, une étape, un jour de Paris. */
export interface FolieEventFunnelCountView {
  readonly sessionId: string;
  readonly step: FolieEventFunnelStep;
  /** `YYYY-MM-DD`. */
  readonly day: string;
  readonly count: number;
}

/** **Le parcours d'un événement** : zéros compris dans les totaux, et personne n'y figure. */
export interface FolieEventFunnelView {
  readonly totals: readonly FolieEventFunnelTotalView[];
  readonly counts: readonly FolieEventFunnelCountView[];
}

/** Un jour de vente d'un tarif. */
export interface FolieEventSalesDayView {
  /** `YYYY-MM-DD`, à Paris. */
  readonly day: string;
  readonly count: number;
}

/**
 * **La courbe des ventes** : les places prises par jour et par tarif, payées et
 * gratuites, sans les offertes. Un jour sans vente n'y est pas.
 */
export interface FolieEventSalesCurveView {
  readonly ticketTypes: readonly {
    readonly id: string;
    readonly name: string;
    readonly days: readonly FolieEventSalesDayView[];
  }[];
}

/** D'où un prix a été changé : l'échelle d'un tarif, la liste des tarifs, ou l'événement récurrent. */
export type FolieEventPriceChangeSource = "steps" | "ticket_types" | "recurring";

export interface FolieEventPriceChangeView {
  readonly id: string;
  readonly source: FolieEventPriceChangeSource;
  readonly at: string;
  /** `null` : le système. */
  readonly by: string | null;
  /** Ce qui a changé de prix ; vide pour la liste des tarifs entière. */
  readonly subject: string;
  readonly from: readonly string[];
  readonly to: readonly string[];
}

/** **L'historique des prix**, du plus récent au plus ancien. */
export interface FolieEventPriceHistoryView {
  readonly changes: readonly FolieEventPriceChangeView[];
  /** D'autres, plus anciens, sont au journal d'activité. */
  readonly truncated: boolean;
}
