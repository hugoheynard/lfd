import type { BasketFamily, BasketFigures, BasketTier } from "@lfd/backoffice-contracts";

/** Les commandes d'une fenêtre ; `tier` nul : toutes tailles confondues. */
export interface BasketFigureTally {
  readonly span: number;
  readonly tier: BasketTier | null;
  readonly orders: number;
  readonly goodsHtCents: number;
  readonly medianHtCents: number;
}

/**
 * Le montant HT d'articles d'une fenêtre, remises de commande réparties — donc
 * en fractions de centime, jamais arrondi avant la moyenne.
 */
export interface BasketLineTally {
  readonly span: number;
  /** La famille du catalogue servi aujourd'hui ; `null` hors catalogue. */
  readonly familyId: string | null;
  readonly familyName: string | null;
  readonly goodsHtCents: number;
}

/** Le libellé d'un article que le catalogue servi ne range nulle part. */
export const OUTSIDE_CATALOGUE_LABEL = "Hors catalogue";

const NO_ORDER: BasketFigures = { orders: 0, averageHtCents: null, medianHtCents: null };

/** Le panier d'une fenêtre : la définition de la carte « Panier moyen » de la page CA. */
export function basketFiguresOf(
  tallies: readonly BasketFigureTally[],
  span: number,
): BasketFigures {
  const total = tallies.find((tally) => tally.span === span && tally.tier === null);
  if (total === undefined || total.orders === 0) {
    return NO_ORDER;
  }
  return {
    orders: total.orders,
    averageHtCents: Math.round(total.goodsHtCents / total.orders),
    medianHtCents: Math.round(total.medianHtCents),
  };
}

/** Les familles des cases, une fois chacune, de la plus grosse à la plus petite. */
export function basketFamiliesOf(tallies: readonly BasketLineTally[]): readonly BasketFamily[] {
  const totals = new Map<string | null, { readonly name: string; readonly goods: number }>();
  for (const { familyId, familyName, goodsHtCents } of tallies) {
    const known = totals.get(familyId);
    totals.set(familyId, {
      name: known?.name ?? familyName ?? OUTSIDE_CATALOGUE_LABEL,
      goods: (known?.goods ?? 0) + goodsHtCents,
    });
  }
  return [...totals]
    .sort(([, left], [, right]) => right.goods - left.goods || left.name.localeCompare(right.name))
    .map(([familyId, { name }]) => ({ familyId, name }));
}

/**
 * **Partage un montant entier au prorata des poids**, au plus fort reste : les
 * parts sont entières et leur somme est le montant. Des poids tous nuls ne se
 * partagent rien. Les ex aequo vont au premier.
 */
export function shareCents(total: number, weights: readonly number[]): readonly number[] {
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  if (sum <= 0) {
    return weights.map(() => 0);
  }
  const exact = weights.map((weight) => (total * weight) / sum);
  const shares = exact.map(Math.floor);
  const missing = total - shares.reduce((acc, share) => acc + share, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((left, right) => right.rest - left.rest || left.index - right.index);
  for (const { index } of byRemainder.slice(0, missing)) {
    shares[index] = (shares[index] ?? 0) + 1;
  }
  return shares;
}

/** Une case d'articles qui nomme l'article et la taille du panier où il se trouve. */
export interface BasketProductTally extends BasketLineTally {
  readonly sku: string;
  /** Le nom de la ligne la plus récente de la case. */
  readonly name: string;
  readonly tier: BasketTier;
}
