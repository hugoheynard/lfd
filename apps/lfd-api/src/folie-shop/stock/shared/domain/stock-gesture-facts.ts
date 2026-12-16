import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les gestes immédiats sur le stock (`plan-stock.md`, § 5.1, § 5.2), dont la
 * trace est le registre et ce fait, et les réglages d'un emplacement (§ 10). Le sujet est
 * l'emplacement ; `movementSourceId` relie le fait à ses mouvements. Des
 * valeurs écrites : elles gardent leur nom.
 */
export const STOCK_GESTURE_FACTS = {
  allocated: "folie_shop_stock.allocated",
  deallocated: "folie_shop_stock.deallocated",
  binsMoved: "folie_shop_stock.bins_moved",
  replenishmentSet: "folie_shop_stock.replenishment_set",
  replenishmentWithdrawn: "folie_shop_stock.replenishment_withdrawn",
  doubtRaised: "folie_shop_stock.doubt_raised",
  doubtSettled: "folie_shop_stock.doubt_settled",
  countCadenceSet: "folie_shop_stock.count_cadence_set",
  approvalThresholdSet: "folie_shop_stock.approval_threshold_set",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const STOCK_LOCATION_SUBJECT = "folie_shop_stock_location";
