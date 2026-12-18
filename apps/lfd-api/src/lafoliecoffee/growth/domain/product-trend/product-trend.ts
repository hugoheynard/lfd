import type { ProductTrendBar, ProductTrendFigures } from "@lfd/backoffice-contracts";

import type { DaySpan } from "../revenue/revenue-periods.js";

/** Les lignes d'un produit sur un jour de passation à Paris, déjà additionnées. */
export interface ProductDayTally extends ProductTrendFigures {
  /** `AAAA-MM-JJ`. */
  readonly day: string;
}

const NOTHING: ProductTrendFigures = { orders: 0, pieces: 0, weightGrams: 0, revenueHtCents: 0 };

/**
 * Les barres d'un produit (pur) : une barre sans vente vaut zéro, elle ne
 * disparaît pas. Une commande n'a qu'un jour de passation, donc compter ses
 * commandes jour par jour puis les additionner ne la compte jamais deux fois.
 */
export function productTrendBarsOf(
  spans: readonly DaySpan[],
  tallies: readonly ProductDayTally[],
): readonly ProductTrendBar[] {
  return spans.map((span) => ({
    ...span,
    ...tallies
      .filter((tally) => tally.day >= span.from && tally.day <= span.to)
      .reduce<ProductTrendFigures>(
        (sum, tally) => ({
          orders: sum.orders + tally.orders,
          pieces: sum.pieces + tally.pieces,
          weightGrams: sum.weightGrams + tally.weightGrams,
          revenueHtCents: sum.revenueHtCents + tally.revenueHtCents,
        }),
        NOTHING,
      ),
  }));
}
