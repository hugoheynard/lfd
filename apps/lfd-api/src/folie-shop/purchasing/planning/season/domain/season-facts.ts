import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits d'une saison, sous le sujet `folie_shop_season` (`plan-stock.md`,
 * § 10.3 bis). Des valeurs écrites : elles gardent leur nom. Un budget ou un
 * taux posé se dit sans son montant.
 */
export const SEASON_FACTS = {
  declared: "folie_shop_season.declared",
  detailsChanged: "folie_shop_season.details_changed",
  archived: "folie_shop_season.archived",
  restored: "folie_shop_season.restored",
  productSet: "folie_shop_season.product_set",
  productRemoved: "folie_shop_season.product_removed",
  budgetSet: "folie_shop_season.budget_set",
  budgetWithdrawn: "folie_shop_season.budget_withdrawn",
  planRateSet: "folie_shop_season.plan_rate_set",
  planRateWithdrawn: "folie_shop_season.plan_rate_withdrawn",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const SEASON_SUBJECT = "folie_shop_season";
