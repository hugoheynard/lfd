import type { ProductSalesRow } from '@lfd/backoffice-contracts';

/** Pourquoi un produit n'a pas de vraie comparaison ; `null` : vendu sur les deux périodes. */
export type MoverStory = 'first' | 'back' | 'stopped' | null;

export interface Mover {
  readonly sku: string;
  readonly name: string;
  /** L'écart de HT avec la période précédente, en centimes signés. */
  readonly gapCents: number;
  readonly story: MoverStory;
}

export const STORY_LABELS: Readonly<Record<Exclude<MoverStory, null>, string>> = {
  first: 'Première vente',
  back: 'De retour',
  stopped: 'Plus vendu sur la période',
};

/** Au-delà, les barres ne se lisent plus. */
const MOVERS_PER_SIDE = 8;

export function moverOf(row: ProductSalesRow): Mover {
  return {
    sku: row.sku,
    name: row.name,
    gapCents: row.revenueHtCents - row.previous.revenueHtCents,
    story: storyOf(row),
  };
}

function storyOf(row: ProductSalesRow): MoverStory {
  if (row.orders === 0) {
    return row.previous.orders === 0 ? null : 'stopped';
  }
  if (row.firstSale) {
    return 'first';
  }
  return row.previous.orders === 0 ? 'back' : null;
}

/**
 * **Les plus fortes hausses puis les plus fortes baisses**, en euros et non en
 * pourcentage : un article passé d'une vente à deux ne doit pas écraser le reste.
 */
export function topMoversOf(rows: readonly ProductSalesRow[]): readonly Mover[] {
  const movers = rows
    .map(moverOf)
    .filter((mover) => mover.gapCents !== 0)
    .sort((left, right) => right.gapCents - left.gapCents);
  const up = movers.filter((mover) => mover.gapCents > 0).slice(0, MOVERS_PER_SIDE);
  const down = movers.filter((mover) => mover.gapCents < 0).slice(-MOVERS_PER_SIDE);
  return [...up, ...down];
}
