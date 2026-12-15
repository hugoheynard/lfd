import type { LocalizedText } from "../shared/domain/localized-text.js";

/**
 * Ce qui classe une déclinaison : son produit, sa catégorie, sa taille, sa
 * couleur et la référence de son fournisseur — de quoi ranger un SKU sans
 * lire le catalogue (`plan-stock.md`, § 2 et § 11).
 */
export interface VariantClassification {
  readonly sku: string;
  readonly productId: string;
  readonly productName: LocalizedText;
  readonly categoryId: string;
  /** `null` : le produit n'a pas d'axe taille. */
  readonly sizeId: string | null;
  readonly sizeCode: string | null;
  /** `null` : le produit n'a pas d'axe couleur. */
  readonly colourId: string | null;
  readonly colourName: LocalizedText | null;
  /** Le fournisseur et sa référence, ensemble ou aucun. */
  readonly supplierName: string | null;
  readonly supplierReference: string | null;
  /** Ni arrêtée, ni supprimée. */
  readonly active: boolean;
}

/**
 * **Le classement de déclinaisons, par lot de SKU** (`plan-stock.md`, § 11),
 * pour le stock et les achats. Les déclinaisons arrêtées comprises — le
 * stock en garde et les vend —, jamais les supprimées. Un nombre de requêtes
 * fixe, quel que soit le lot.
 */
export abstract class VariantClassificationReader {
  /** Un SKU inconnu ou supprimé n'a pas d'entrée. */
  abstract classificationsOf(
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, VariantClassification>>;
}
