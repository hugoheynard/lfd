import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits de la grille de tailles, sous le sujet `folie_shop_size_chart`.
 * Des valeurs écrites : elles gardent leur nom (`plan-catalogue.md`, § 6.1).
 */
export const SIZE_CHART_FACTS = {
  declared: "folie_shop_size_chart.declared",
  renamed: "folie_shop_size_chart.renamed",
  sizeAdded: "folie_shop_size_chart.size_added",
  sizesReordered: "folie_shop_size_chart.sizes_reordered",
  sizeRetired: "folie_shop_size_chart.size_retired",
  sizeRestored: "folie_shop_size_chart.size_restored",
  measurementsSet: "folie_shop_size_chart.measurements_set",
  archived: "folie_shop_size_chart.archived",
  restored: "folie_shop_size_chart.restored",
  deleted: "folie_shop_size_chart.deleted",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const SIZE_CHART_SUBJECT = "folie_shop_size_chart";
