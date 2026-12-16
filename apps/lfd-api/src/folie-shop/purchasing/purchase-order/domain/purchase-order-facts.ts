import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits de la commande fournisseur, sous le sujet
 * `folie_shop_purchase_order`. Des valeurs écrites : elles gardent leur nom
 * (`plan-stock.md`, § 11). Aucun ne porte de prix.
 */
export const PURCHASE_ORDER_FACTS = {
  drafted: "folie_shop_purchase_order.drafted",
  lineAdded: "folie_shop_purchase_order.line_added",
  lineRemoved: "folie_shop_purchase_order.line_removed",
  lineReduced: "folie_shop_purchase_order.line_reduced",
  linePriced: "folie_shop_purchase_order.line_priced",
  estimatedArrivalChanged: "folie_shop_purchase_order.estimated_arrival_changed",
  supplierReferenceChanged: "folie_shop_purchase_order.supplier_reference_changed",
  seasonChanged: "folie_shop_purchase_order.season_changed",
  budgetOverrunAccepted: "folie_shop_purchase_order.budget_overrun_accepted",
  placed: "folie_shop_purchase_order.placed",
  cancelled: "folie_shop_purchase_order.cancelled",
  closed: "folie_shop_purchase_order.closed",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const PURCHASE_ORDER_SUBJECT = "folie_shop_purchase_order";
