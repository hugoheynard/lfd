import type { SizeWeight } from "../entities/size-curve.js";
import { mondayOf } from "../../../shared/domain/iso-week.js";

/** Une saison finie, et les produits qu'elle vendait. */
export interface PastSeason {
  readonly salesFrom: string;
  readonly salesTo: string;
  readonly products: readonly { readonly productId: string }[];
}

/** Une déclinaison rangée : sa catégorie et sa taille. */
export interface SizedVariant {
  readonly sku: string;
  readonly productId: string;
  readonly categoryId: string;
  readonly sizeCode: string | null;
}

export interface ObservedCurve {
  readonly weights: readonly SizeWeight[];
  /** Les pièces vendues dont elle est tirée. */
  readonly pieces: number;
}

/**
 * **Les courbes de tailles que les saisons finies ont vendues**
 * (`plan-stock.md`, § 10.3 bis), par catégorie. Une semaine compte dans une
 * saison si elle la touche. Une catégorie qui n'a rien vendu n'a pas de courbe :
 * celle qu'on a saisie sert alors.
 */
export function observedCurves(
  seasons: readonly PastSeason[],
  variants: readonly SizedVariant[],
  sold: readonly { readonly sku: string; readonly monday: string; readonly pieces: number }[],
): ReadonlyMap<string, ObservedCurve> {
  const bySku = new Map(variants.map((variant) => [variant.sku, variant]));
  const windows = seasons.map(({ salesFrom, salesTo, products }) => ({
    first: mondayOf(salesFrom),
    last: salesTo,
    products: new Set(products.map(({ productId }) => productId)),
  }));
  const pieces = new Map<string, Map<string, number>>();
  for (const { sku, monday, pieces: count } of sold) {
    const variant = bySku.get(sku);
    if (variant?.sizeCode === undefined || variant.sizeCode === null) {
      continue;
    }
    const { productId, categoryId, sizeCode } = variant;
    const inSeason = windows.some(
      ({ first, last, products }) => products.has(productId) && first <= monday && monday <= last,
    );
    if (inSeason) {
      const sizes = pieces.get(categoryId) ?? new Map<string, number>();
      pieces.set(categoryId, sizes.set(sizeCode, (sizes.get(sizeCode) ?? 0) + count));
    }
  }
  return new Map([...pieces].map(([categoryId, sizes]) => [categoryId, curveOf(sizes)]));
}

function curveOf(sizes: ReadonlyMap<string, number>): ObservedCurve {
  const weights = [...sizes].map(([sizeCode, weight]) => ({ sizeCode, weight }));
  return { weights, pieces: weights.reduce((sum, { weight }) => sum + weight, 0) };
}
