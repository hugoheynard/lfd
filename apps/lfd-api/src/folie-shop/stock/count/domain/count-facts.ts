import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits de l'inventaire, sous le sujet `folie_shop_stock_count`
 * (`plan-stock.md`, § 5.8). Des valeurs écrites : elles gardent leur nom.
 * Aucun ne porte de montant.
 */
export const COUNT_FACTS = {
  opened: "folie_shop_stock_count.opened",
  lineCounted: "folie_shop_stock_count.line_counted",
  lineRestarted: "folie_shop_stock_count.line_restarted",
  scanDismissed: "folie_shop_stock_count.scan_dismissed",
  submitted: "folie_shop_stock_count.submitted",
  validated: "folie_shop_stock_count.validated",
  approved: "folie_shop_stock_count.approved",
  sentBack: "folie_shop_stock_count.sent_back",
  cancelled: "folie_shop_stock_count.cancelled",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const COUNT_SUBJECT = "folie_shop_stock_count";
