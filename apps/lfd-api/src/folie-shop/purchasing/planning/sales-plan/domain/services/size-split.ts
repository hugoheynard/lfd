import { splitByLargestRemainder } from "../../../../../stock/channels/index.js";
import type { SizeWeight } from "../entities/size-curve.js";

/** Une déclinaison à acheter. */
export interface PlannedVariant {
  readonly sku: string;
  /** `null` : le produit n'a pas d'axe taille. */
  readonly sizeCode: string | null;
}

export interface SizeSplit {
  /** Par SKU ; `null` : aucune courbe ne dit comment répartir. */
  readonly pieces: ReadonlyMap<string, number> | null;
  /** Les tailles du produit que la courbe ne connaît pas : elles ne reçoivent rien. */
  readonly sizesWithoutWeight: readonly string[];
}

/**
 * **Répartit la quantité d'un produit entre ses tailles** (`plan-stock.md`,
 * § 10.3 bis), au plus fort reste : la somme redonne la quantité. Les
 * déclinaisons d'une même taille (ses couleurs) se partagent sa part à égalité.
 * Un produit sans axe taille se répartit à égalité, sans courbe.
 *
 * @param variants les déclinaisons à commander, dans l'ordre des tailles.
 * @param curve `null` : ni saison passée, ni courbe saisie.
 */
export function splitBySize(
  pieces: number,
  variants: readonly PlannedVariant[],
  curve: readonly SizeWeight[] | null,
): SizeSplit {
  const sizes = [...new Set(variants.map(({ sizeCode }) => sizeCode))];
  const sized = sizes.filter((size) => size !== null);
  const weights = new Map<string | null, number>(
    (curve ?? []).map(({ sizeCode, weight }) => [sizeCode, weight]),
  );
  const weightOf = (size: string | null): number => (size === null ? 1 : (weights.get(size) ?? 0));
  const sizesWithoutWeight = sized.filter((size) => weightOf(size) === 0);
  if (variants.length === 0 || sizesWithoutWeight.length === sizes.length) {
    return { pieces: null, sizesWithoutWeight };
  }
  const shares = split(pieces, sizes.map(weightOf));
  const bySku = new Map(
    sizes.flatMap((size, index) => {
      const skus = variants.filter(({ sizeCode }) => sizeCode === size).map(({ sku }) => sku);
      const parts = split(
        shares[index] ?? 0,
        skus.map(() => 1),
      );
      return skus.map((sku, rank) => [sku, parts[rank] ?? 0] as const);
    }),
  );
  return { pieces: bySku, sizesWithoutWeight };
}

function split(total: number, weights: readonly number[]): readonly number[] {
  return splitByLargestRemainder(BigInt(total), weights.map(BigInt)).map(Number);
}
