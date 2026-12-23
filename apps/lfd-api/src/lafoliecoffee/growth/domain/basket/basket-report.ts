import {
  BASKET_TIERS,
  type BasketFamily,
  type BasketFlow,
  type BasketPeriod,
  type BasketProduct,
  type BasketReportView,
  type RevenuePeriodKey,
} from "@lfd/backoffice-contracts";

import type { DaySpan, RevenuePeriods } from "../revenue/revenue-periods.js";
import {
  basketFamiliesOf,
  basketFiguresOf,
  shareCents,
  type BasketFigureTally,
  type BasketProductTally,
} from "./basket-tallies.js";

/** Le rang des deux fenêtres lues, dans l'ordre où {@link basketSpansOf} les donne. */
const CURRENT = 0;
const PREVIOUS = 1;

/** Les deux fenêtres à lire : la période, puis celle à qui elle se compare. */
export function basketSpansOf({ current, previous }: RevenuePeriods): readonly DaySpan[] {
  return [current, previous];
}

/**
 * **De quoi est fait le panier moyen d'une période** (pur) : les familles vers
 * les tailles de panier, et l'apport de chaque article, comparés à la période
 * précédente. Tout est exprimé en euros du panier moyen, jamais en CA : deux
 * périodes au nombre de commandes différent restent comparables.
 */
export function basketReportOf(
  period: RevenuePeriodKey,
  periods: RevenuePeriods,
  figures: readonly BasketFigureTally[],
  lines: readonly BasketProductTally[],
): BasketReportView {
  const families = basketFamiliesOf(lines);
  return {
    period,
    families,
    current: periodOf(periods.current, CURRENT, families, figures, lines),
    previous: periodOf(periods.previous, PREVIOUS, families, figures, lines),
    products: productsOf(figures, lines),
  };
}

function periodOf(
  span: DaySpan,
  index: number,
  families: readonly BasketFamily[],
  figures: readonly BasketFigureTally[],
  lines: readonly BasketProductTally[],
): BasketPeriod {
  const basket = basketFiguresOf(figures, index);
  const mine = lines.filter((line) => line.span === index);
  const cells = families.flatMap(({ familyId }) =>
    BASKET_TIERS.map((tier) => ({ familyId, tier })),
  );
  const shares = shareCents(
    basket.averageHtCents ?? 0,
    cells.map(({ familyId, tier }) =>
      mine
        .filter((line) => line.familyId === familyId && line.tier === tier)
        .reduce((sum, line) => sum + line.goodsHtCents, 0),
    ),
  );
  const flows: readonly BasketFlow[] = cells
    .map((cell, rank) => ({ ...cell, averageHtCents: shares[rank] ?? 0 }))
    .filter((flow) => flow.averageHtCents > 0);
  return { ...span, ...basket, flows };
}

/**
 * L'apport de chaque article, arrondi pour lui seul. Un article qui n'apporte
 * pas un centime au panier moyen, ni maintenant ni avant, n'a pas de ligne.
 */
function productsOf(
  figures: readonly BasketFigureTally[],
  lines: readonly BasketProductTally[],
): readonly BasketProduct[] {
  const ordersAt = (span: number): number => basketFiguresOf(figures, span).orders;
  const orders = { [CURRENT]: ordersAt(CURRENT), [PREVIOUS]: ordersAt(PREVIOUS) };
  const bySku = new Map<string, BasketProductTally[]>();
  for (const line of lines) {
    bySku.set(line.sku, [...(bySku.get(line.sku) ?? []), line]);
  }
  return [...bySku]
    .map(([sku, mine]): BasketProduct => {
      const averageAt = (span: typeof CURRENT | typeof PREVIOUS): number => {
        const goods = mine
          .filter((line) => line.span === span)
          .reduce((sum, line) => sum + line.goodsHtCents, 0);
        return goods === 0 ? 0 : Math.round(goods / orders[span]);
      };
      const named = mine.find((line) => line.span === CURRENT) ?? mine[0];
      return {
        sku,
        name: named?.name ?? sku,
        familyId: named?.familyId ?? null,
        averageHtCents: averageAt(CURRENT),
        previousAverageHtCents: averageAt(PREVIOUS),
      };
    })
    .filter((product) => product.averageHtCents > 0 || product.previousAverageHtCents > 0)
    .sort(
      (left, right) =>
        right.averageHtCents - left.averageHtCents ||
        right.previousAverageHtCents - left.previousAverageHtCents ||
        left.sku.localeCompare(right.sku),
    );
}
