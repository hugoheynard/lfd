import type {
  EventReportFigures,
  PresenceFigures,
  RateFigures,
  ResaleFigures,
  TicketTally,
} from "./ports/event-report.reader.js";

/** Une ligne de recette : ce qu'un taux a encaissé, ce qu'on en rend, ce qui reste. */
export interface RateRevenue extends RateFigures {
  /** Encaissé moins le remboursement décidé, parti ou non. */
  readonly netCents: number;
}

/** L'argent de l'événement, net de ce que `payment` a réellement rendu. */
export interface EventRevenue {
  readonly byRate: readonly RateRevenue[];
  readonly paidPurchases: number;
  readonly collectedCents: number;
  readonly unticketedCents: number;
  readonly refundDecidedCents: number;
  readonly refundedCents: number;
  /** Décidé et pas encore rendu : le bilan le montre « à rendre ». */
  readonly toRefundCents: number;
  /** Encaissé moins rendu par `payment` ; les remboursements à la main n'y sont pas déduits. */
  readonly netCents: number;
  readonly refundedByHand: { readonly purchases: number; readonly collectedCents: number };
}

export interface EventPresence extends PresenceFigures {
  /** Les personnes venues : billets entrés et entrées sans billet. */
  readonly attended: number;
}

/** **Le bilan d'un événement** (`plan-e5.md`, § 6.5) : billets, porte et recette. */
export interface EventReport {
  readonly tickets: {
    readonly sold: TicketTally;
    readonly offered: TicketTally;
    readonly free: TicketTally;
    readonly reissued: number;
    readonly refunded: number;
    readonly resold: ResaleFigures;
  };
  readonly presence: EventPresence;
  readonly revenue: EventRevenue;
}

/**
 * Assemble le bilan à partir des comptes de la base. Deux nets, parce qu'ils
 * ne disent pas la même chose : par taux, le net déduit ce qu'on a DÉCIDÉ de
 * rendre — seule la ligne de décision porte un taux ; au total, il déduit ce
 * que `payment` a RENDU (`order_refund`), et l'écart se lit dans « à rendre ».
 * Un billet annulé dont le remboursement est arrêté reste de l'argent dû.
 */
export function eventReportOf(figures: EventReportFigures): EventReport {
  const { sold, offered, free, reissued, refundedTickets, resales, presence, rates, money } =
    figures;
  return {
    tickets: { sold, offered, free, reissued, refunded: refundedTickets, resold: resales },
    presence: { ...presence, attended: presence.ticketEntries + presence.walkIns },
    revenue: {
      byRate: rates.map((rate) => ({
        ...rate,
        netCents: rate.collectedCents - rate.refundDecidedCents,
      })),
      paidPurchases: money.paidPurchases,
      collectedCents: money.collectedCents,
      unticketedCents: money.unticketedCents,
      refundDecidedCents: money.refundDecidedCents,
      refundedCents: money.refundedCents,
      toRefundCents: money.toRefundCents,
      netCents: money.collectedCents - money.refundedCents,
      refundedByHand: {
        purchases: money.refundedByHandPurchases,
        collectedCents: money.refundedByHandCollectedCents,
      },
    },
  };
}
