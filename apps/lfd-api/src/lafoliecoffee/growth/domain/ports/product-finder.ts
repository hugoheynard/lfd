import type { ProductSearchHit } from "@lfd/backoffice-contracts";

/** Retrouver un produit vendu ou servi par son nom ou son SKU. */
export abstract class ProductFinder {
  /** Chaque mot, déjà plié, se trouve dans le nom ou le SKU ; les produits servis d'abord. */
  abstract search(words: readonly string[], limit: number): Promise<readonly ProductSearchHit[]>;
}
