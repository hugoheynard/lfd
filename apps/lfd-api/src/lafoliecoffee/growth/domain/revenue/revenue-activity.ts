import type { RevenueActivityShare } from "@lfd/backoffice-contracts";

import type { ActivityFamilyCatalog } from "../../../activity-families/index.js";

/** Le CA pro d'une période et d'un code NAF de société, additionné en base. */
export interface RevenueActivityTally {
  readonly period: "current" | "previous";
  /** Tel que la société le porte (`56.10A`, `5610A`, ou vide). */
  readonly nafCode: string;
  readonly orders: number;
  readonly revenueHtCents: number;
}

/**
 * **Le CA pro par famille d'activité** (pur) : chaque code replié dans sa
 * case par le catalogue, dans l'ordre du réglage puis `other`, puis
 * `unknown`. Toutes les cases sont rendues, à zéro sans vente : l'assiette
 * ne change pas d'une période à l'autre.
 */
export function revenueByActivity(
  catalog: ActivityFamilyCatalog,
  tallies: readonly RevenueActivityTally[],
): readonly RevenueActivityShare[] {
  const byCell = new Map<string, Omit<RevenueActivityShare, "key" | "label">>();
  for (const tally of tallies) {
    const key = catalog.familyOf(tally.nafCode);
    const known = byCell.get(key) ?? { orders: 0, revenueHtCents: 0, previousRevenueHtCents: 0 };
    byCell.set(
      key,
      tally.period === "current"
        ? {
            ...known,
            orders: known.orders + tally.orders,
            revenueHtCents: known.revenueHtCents + tally.revenueHtCents,
          }
        : { ...known, previousRevenueHtCents: known.previousRevenueHtCents + tally.revenueHtCents },
    );
  }
  return catalog.cells().map((cell) => ({
    key: cell.key,
    label: cell.label,
    ...(byCell.get(cell.key) ?? { orders: 0, revenueHtCents: 0, previousRevenueHtCents: 0 }),
  }));
}
