import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Le fait d'un lot de ventes saisi (`plan-stock.md`, § 8) : une valeur écrite, sans montant. */
export const SHOP_SALES_FACTS = {
  recorded: "folie_shop_shop_sales.recorded",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const SHOP_SALES_SUBJECT = "folie_shop_shop_sales";
