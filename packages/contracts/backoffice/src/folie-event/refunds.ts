import type { FolieEventTicketState } from "./ticketing.js";

/**
 * L'argent rendu, vu par l'équipe (`plan-e5.md`, § 6 et § 12.9) : l'aperçu et
 * le suivi d'une annulation, le remboursement d'une commande, les demandes des
 * acheteurs, ce qui reste à rendre et les factures à reprendre.
 */

/** `open` : pas encore payée ; `paid_unfulfilled` : payée sans place. */
export type FolieEventPurchaseState =
  "open" | "paid" | "paid_unfulfilled" | "refunded_by_hand" | "refunded";

/** Pourquoi un billet ne se rend pas : entré, déjà rendu, ou reporté (son réémis se rend). */
export type FolieEventRefundBlock = "used" | "refunded" | "rescheduled" | "transferred" | "resold";

/** Pourquoi une demande d'acheteur tomberait au lieu d'être accordée. */
export type FolieEventRefundWishLapse =
  "ticket_used" | "session_started" | "ticket_refunded" | "session_rescheduled";

/** **L'aperçu d'une annulation payante** (`plan-e5.md`, § 6.4) : ce que « Valider » rendra. */
export interface FolieEventCancellationPreviewView {
  /** Les commandes payées qui ont un billet à rendre : à renvoyer tel quel à la validation. */
  readonly purchases: number;
  /** Le montant à rendre, en centimes : à renvoyer tel quel à la validation. */
  readonly amountCents: number;
  readonly tickets: number;
  /** Les billets payés déjà entrés : ils restent, et ne se rendent pas (question 4). */
  readonly usedTickets: number;
  /** Les billets gratuits et offerts encore valides : annulés, sans argent. */
  readonly freeTickets: number;
  /** Les commandes payées sans place : elles restent dans « À rembourser ». */
  readonly unfulfilledPurchases: number;
}

/** La décision d'annulation payante, telle que la personne l'a validée. */
export interface FolieEventCancellationDecisionView {
  readonly id: string;
  readonly decidedBy: string;
  readonly decidedAt: string;
  readonly announcedPurchases: number;
  readonly announcedCents: number;
}

/**
 * **Le suivi des remboursements** d'une soirée annulée (`plan-e5.md`, § 6.4).
 * Sans décision d'annulation payante, `cancellation` est `null` et tout vaut zéro.
 */
export interface FolieEventRefundTrackingView {
  readonly cancellation: FolieEventCancellationDecisionView | null;
  /** Les commandes déjà remboursées par l'exécuteur : « 300 sur 1 000 traitées ». */
  readonly treatedPurchases: number;
  /** Les commandes qui attendent encore leur remboursement. */
  readonly remainingPurchases: number;
  /** Ce que les décisions ont demandé à `payment`, en centimes. */
  readonly decidedCents: number;
  /** Ce que `payment` dit avoir rendu sur ces commandes, en centimes. */
  readonly refundedCents: number;
  /** La dernière commande traitée ; `null` : aucune encore. */
  readonly lastProgressAt: string | null;
  /**
   * Les commandes que l'exécuteur ne reprend plus après cinq échecs : leur
   * dernier refus, à corriger avant de les relancer.
   */
  readonly setAside: readonly FolieEventSetAsideRefundView[];
}

/** Une commande mise de côté par l'exécuteur. */
export interface FolieEventSetAsideRefundView {
  readonly purchaseId: string;
  readonly buyerName: string;
  readonly failures: number;
  readonly lastError: string;
  readonly setAsideAt: string;
}

/** Un billet de la commande dans l'aperçu : ce qu'il a payé, et s'il peut se rendre. */
export interface FolieEventRefundPreviewTicketView {
  readonly id: string;
  readonly code: string;
  readonly ticketTypeName: string;
  readonly startsAt: string;
  readonly state: FolieEventTicketState;
  /** Le prix payé, remise comprise, tel qu'il se rendrait. */
  readonly priceCents: number;
  readonly vatRatePercent: number | null;
  /** `used` : entré ; `refunded` : déjà rendu ; `rescheduled` : reporté, le réémis se rend ; `transferred` : donné, celui du nouveau porteur se rend ; `null` : il se rend. */
  readonly block: FolieEventRefundBlock | null;
  /** L'acheteur a demandé son remboursement, en attente de validation. */
  readonly pendingWish: boolean;
}

/**
 * **L'aperçu d'un remboursement** (`plan-e5.md`, § 6.2 et § 7) : avant de
 * valider, les billets, leur prix payé et le compte qui a encaissé — l'argent
 * revient par lui, même si l'événement en a changé depuis.
 */
export interface FolieEventRefundPreviewView {
  readonly purchaseId: string;
  readonly state: FolieEventPurchaseState;
  readonly buyerName: string;
  readonly totalCents: number;
  readonly cardAccount: string;
  /** La commande accepte encore une décision de remboursement. */
  readonly refundable: boolean;
  /** Payée sans place : tout l'encaissé se rend, sans choisir de billet. */
  readonly rendersRemainder: boolean;
  readonly tickets: readonly FolieEventRefundPreviewTicketView[];
}

/**
 * Ce qu'une sélection rendrait : des billets d'une commande, ou un lot de
 * demandes. Le serveur le calcule ; l'écran ne somme rien.
 */
export interface FolieEventRefundTotalView {
  readonly amountCents: number;
}

/** Une demande de remboursement en attente, telle que l'équipe la valide. */
export interface FolieEventRefundWishView {
  readonly id: string;
  readonly purchaseId: string;
  readonly buyerName: string;
  readonly ticketId: string;
  readonly ticketCode: string;
  readonly ticketTypeName: string;
  readonly startsAt: string;
  readonly priceCents: number;
  readonly requestedAt: string;
  /** Ce qui la ferait tomber si on la validait maintenant ; `null` : elle serait accordée. */
  readonly willLapse: FolieEventRefundWishLapse | null;
}

/** Une commande à rembourser, telle que l'équipe la lit (`plan-e4.md`, § 13, point 5). */
export interface FolieEventRefundDueView {
  readonly purchaseId: string;
  readonly name: string;
  readonly email: string;
  readonly totalCents: number;
  readonly cardAccount: string;
  readonly state: "paid" | "paid_unfulfilled";
  readonly paidAt: string;
  /** `unfulfilled` : payée sans place ; `tickets_cancelled` : un billet payé annulé. */
  readonly reason: "unfulfilled" | "tickets_cancelled" | "resold";
  readonly cancelledTickets: number;
  /** Ce qui reste à rendre : l'encaissé d'une commande sans place, ou le prix payé de ces billets. */
  readonly dueCents: number;
  readonly overbooked: boolean;
  /** `resold` : l'annonce vendue, à relancer ; `null` pour les autres. */
  readonly resaleListingId: string | null;
}

/** Une commande de « Factures à reprendre », telle que l'équipe la lit. */
export interface FolieEventInvoiceRefusalView {
  readonly purchaseId: string;
  readonly buyerName: string;
  readonly totalCents: number;
  readonly paidAt: string | null;
  /** Ce qui manque, en phrases, au dernier essai. */
  readonly reasons: readonly string[];
  readonly attempts: number;
  readonly refusedAt: string;
}
