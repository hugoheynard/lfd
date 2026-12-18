import type { OfferReason } from "../domain/ticket-offer.js";

/**
 * Ce que les routes des billets offerts rendent à l'équipe (`plan-e2.md`,
 * § 5.5). Ces formes vivent dans l'API tant qu'aucun écran ne les lit, comme
 * `ticket.views.ts` : le back-office (E2.5) les emportera dans ses contrats.
 */

/** Les billets émis par une offre, dans l'ordre des personnes. */
export interface FolieEventOfferedTicketsView {
  readonly ticketIds: readonly string[];
}

/** Des billets offerts comptés : combien sont encore valides, et à quelle valeur. */
export interface FolieEventOfferTally {
  readonly count: number;
  /** La somme de leurs valeurs, en centimes. */
  readonly valueCents: number;
}

export interface FolieEventOfferByReasonView extends FolieEventOfferTally {
  readonly reason: OfferReason;
}

export interface FolieEventOfferByStaffView extends FolieEventOfferTally {
  readonly staffUserId: string;
  /** `null` : la fiche n'a pas de nom connu. */
  readonly staffName: string | null;
}

/** **Le bilan des offerts d'un événement**. « Combien sont venus » attend la porte (E3). */
export interface FolieEventOfferReportView {
  /** `null` : sans quota. */
  readonly offerQuota: number | null;
  readonly offered: FolieEventOfferTally;
  /** Les billets offerts puis annulés : ils ne comptent plus au quota. */
  readonly cancelledCount: number;
  readonly byReason: readonly FolieEventOfferByReasonView[];
  readonly byStaff: readonly FolieEventOfferByStaffView[];
}
