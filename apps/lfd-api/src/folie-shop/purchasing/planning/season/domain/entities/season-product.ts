import {
  InvalidReferenceProductsError,
  InvalidTargetPiecesError,
} from "../errors/season-errors.js";

const TARGET_MAX = 1_000_000;
const REFERENCES_MAX = 10;

/** Un produit de l'assortiment, et sa ligne du plan de ventes. */
export interface SeasonProduct {
  readonly productId: string;
  /** Permanent : il se réassort à sa vitesse de vente, pas par le plan. */
  readonly carryOver: boolean;
  /** Les pièces à vendre sur la saison ; `null` : pas encore visées. */
  readonly targetPieces: number | null;
  /** Les produits dont la vente sert de première estimation ; vide : aucun. */
  readonly referenceProductIds: readonly string[];
}

/** @throws {InvalidTargetPiecesError | InvalidReferenceProductsError} */
export function seasonProduct(input: SeasonProduct): SeasonProduct {
  const { productId, carryOver, targetPieces, referenceProductIds } = input;
  if (
    targetPieces !== null &&
    (!Number.isInteger(targetPieces) || targetPieces < 1 || targetPieces > TARGET_MAX)
  ) {
    throw new InvalidTargetPiecesError(TARGET_MAX);
  }
  const distinct = new Set(referenceProductIds);
  if (
    distinct.size !== referenceProductIds.length ||
    distinct.has(productId) ||
    distinct.size > REFERENCES_MAX
  ) {
    throw new InvalidReferenceProductsError(REFERENCES_MAX);
  }
  return { productId, carryOver, targetPieces, referenceProductIds: [...referenceProductIds] };
}

export function sameSeasonProduct(a: SeasonProduct, b: SeasonProduct): boolean {
  return (
    a.productId === b.productId &&
    a.carryOver === b.carryOver &&
    a.targetPieces === b.targetPieces &&
    a.referenceProductIds.join("\u0000") === b.referenceProductIds.join("\u0000")
  );
}
