import type { BasketGrain, BasketTier, BasketTrendView } from "@lfd/backoffice-contracts";

import type { DaySpan } from "../revenue/revenue-periods.js";
import {
  basketFamiliesOf,
  basketFiguresOf,
  shareCents,
  type BasketFigureTally,
  type BasketLineTally,
} from "./basket-tallies.js";

/**
 * **L'évolution du panier moyen** (pure) : à chaque pas, le panier, celui du
 * milieu, ce que chaque famille y apporte, et les commandes par taille. Un pas
 * sans commande reste à sa place, sans panier — zéro ferait croire à une chute.
 */
export function basketTrendOf(
  grain: BasketGrain,
  spans: readonly DaySpan[],
  figures: readonly BasketFigureTally[],
  lines: readonly BasketLineTally[],
): BasketTrendView {
  const families = basketFamiliesOf(lines);
  const points = spans.map((span, index) => {
    const basket = basketFiguresOf(figures, index);
    const mine = lines.filter((line) => line.span === index);
    const shares = shareCents(
      basket.averageHtCents ?? 0,
      families.map(
        ({ familyId }) => mine.find((line) => line.familyId === familyId)?.goodsHtCents ?? 0,
      ),
    );
    return {
      ...span,
      ...basket,
      families: families.map(({ familyId }, rank) => ({
        familyId,
        averageHtCents: shares[rank] ?? 0,
      })),
      tiers: tiersOf(figures, index),
    };
  });
  return { grain, families, points };
}

function tiersOf(
  figures: readonly BasketFigureTally[],
  span: number,
): Readonly<Record<BasketTier, number>> {
  const ordersOf = (tier: BasketTier): number =>
    figures.find((tally) => tally.span === span && tally.tier === tier)?.orders ?? 0;
  return {
    under_20: ordersOf("under_20"),
    from_20: ordersOf("from_20"),
    from_50: ordersOf("from_50"),
    from_100: ordersOf("from_100"),
  };
}
