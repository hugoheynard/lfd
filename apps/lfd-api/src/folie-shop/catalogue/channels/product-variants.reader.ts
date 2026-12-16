import type { LocalizedText } from "../shared/domain/localized-text.js";

/** Une déclinaison d'un produit, rangée pour un plan d'achat. */
export interface ProductVariant {
  readonly sku: string;
  /** `null` : le produit n'a pas d'axe taille. */
  readonly sizeCode: string | null;
  /** Ni arrêtée, ni supprimée : elle se commande. */
  readonly active: boolean;
}

export interface ProductVariants {
  readonly productId: string;
  readonly productName: LocalizedText;
  readonly categoryId: string;
  readonly archived: boolean;
  /** Dans l'ordre des tailles de la grille, puis par SKU ; les arrêtées comprises. */
  readonly variants: readonly ProductVariant[];
}

/**
 * **Les produits et leurs déclinaisons, par lot** (`plan-stock.md`,
 * § 10.3 bis) : les achats tiennent l'assortiment d'une saison en produits, et
 * commandent des SKU. En une requête, quel que soit le lot.
 */
export abstract class ProductVariantsReader {
  /** Un produit inconnu ou supprimé n'a pas d'entrée ; un archivé en a une. */
  abstract variantsOf(productIds: readonly string[]): Promise<ReadonlyMap<string, ProductVariants>>;
}
