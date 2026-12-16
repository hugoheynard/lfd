import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les réglages des achats, par catégorie (`plan-stock.md`, § 10.3,
 * § 10.3 bis), sous le sujet `folie_shop_purchasing_setting`. Des valeurs
 * écrites : elles gardent leur nom.
 */
export const PLANNING_SETTING_FACTS = {
  sizeCurveSet: "folie_shop_purchasing.size_curve_set",
  sizeCurveWithdrawn: "folie_shop_purchasing.size_curve_withdrawn",
  coverageSet: "folie_shop_purchasing.coverage_set",
  coverageWithdrawn: "folie_shop_purchasing.coverage_withdrawn",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const PLANNING_SETTING_SUBJECT = "folie_shop_purchasing_setting";
