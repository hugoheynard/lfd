import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Les faits d'un écart de vente (`plan-stock.md`, § 8) : des valeurs écrites. */
export const DISCREPANCY_FACTS = {
  opened: "folie_shop_stock_discrepancy.opened",
  increased: "folie_shop_stock_discrepancy.increased",
  closed: "folie_shop_stock_discrepancy.closed",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const DISCREPANCY_SUBJECT = "folie_shop_stock_discrepancy";
