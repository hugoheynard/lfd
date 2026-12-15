import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Le sujet des faits d'un emplacement au journal. */
export const LOCATION_SUBJECT = "folie_shop_stock_location";

/** Les faits d'un emplacement (`plan-stock.md`, § 5.1–5.2) : des valeurs écrites, qui gardent leur nom. */
export const LOCATION_FACTS = {
  renamed: "folie_shop_stock_location.renamed",
  reopened: "folie_shop_stock_location.reopened",
  binReopened: "folie_shop_stock_location.bin_reopened",
} as const satisfies Readonly<Record<string, JournalFactType>>;
