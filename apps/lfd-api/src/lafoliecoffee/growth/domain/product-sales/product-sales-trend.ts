import type {
  BasketGrain,
  ProductSalesTrendProduct,
  ProductSalesTrendSeries,
  ProductSalesTrendView,
} from "@lfd/backoffice-contracts";

import type { DaySpan } from "../revenue/revenue-periods.js";
import { OUTSIDE_CATALOGUE_LABEL } from "./product-sales-report.js";

/** Un produit sur un pas ; `span` est le rang du pas dans la fenêtre. */
export interface ProductSpanTally {
  readonly span: number;
  readonly sku: string;
  /** Le nom de la ligne la plus récente du pas. */
  readonly name: string;
  /** La famille du catalogue servi aujourd'hui ; `null` hors catalogue. */
  readonly familyId: string | null;
  readonly familyName: string | null;
  readonly revenueHtCents: number;
}

/**
 * **Les ventes par produit et par famille, pas à pas** (pur). Une famille est
 * la somme de ses produits, un pas sans vente vaut zéro et reste à sa place.
 */
export function productSalesTrendOf(
  grain: BasketGrain,
  spans: readonly DaySpan[],
  tallies: readonly ProductSpanTally[],
): ProductSalesTrendView {
  const products = groupsOf(tallies, (tally) => tally.sku)
    .map((mine): ProductSalesTrendProduct => {
      // Le nom le plus récent : celui du dernier pas qui a vendu.
      const last = mine.reduce((kept, tally) => (tally.span > kept.span ? tally : kept));
      const { sku, name, familyId } = last;
      return { sku, name, familyId, revenueHtCents: valuesOf(spans, mine) };
    })
    .sort(bySize);
  const families = groupsOf(tallies, (tally) => tally.familyId)
    .map((mine): ProductSalesTrendSeries => ({
      familyId: mine[0].familyId,
      name: mine[0].familyName ?? OUTSIDE_CATALOGUE_LABEL,
      revenueHtCents: valuesOf(spans, mine),
    }))
    .sort(bySize);
  return { grain, spans, families, products };
}

type Group = readonly [ProductSpanTally, ...ProductSpanTally[]];

function groupsOf(
  tallies: readonly ProductSpanTally[],
  keyOf: (tally: ProductSpanTally) => string | null,
): readonly Group[] {
  const groups = new Map<string | null, [ProductSpanTally, ...ProductSpanTally[]]>();
  for (const tally of tallies) {
    const known = groups.get(keyOf(tally));
    if (known === undefined) {
      groups.set(keyOf(tally), [tally]);
    } else {
      known.push(tally);
    }
  }
  return [...groups.values()];
}

function valuesOf(
  spans: readonly DaySpan[],
  tallies: readonly ProductSpanTally[],
): readonly number[] {
  return spans.map((_, index) =>
    tallies
      .filter((tally) => tally.span === index)
      .reduce((sum, tally) => sum + tally.revenueHtCents, 0),
  );
}

function bySize(left: ProductSalesTrendSeries, right: ProductSalesTrendSeries): number {
  const total = (series: ProductSalesTrendSeries): number =>
    series.revenueHtCents.reduce((sum, cents) => sum + cents, 0);
  return total(right) - total(left) || left.name.localeCompare(right.name);
}
