import type { LocalizedText } from "../shared/domain/localized-text.js";

/** Un SKU et le produit qui le porte. */
export interface NamedVariant {
  readonly sku: string;
  readonly productId: string;
  readonly productName: LocalizedText;
}

/**
 * **Lesquels de ces SKU sont d'un produit archivé ?** (`plan-stock.md`, § 12)
 * Le catalogue archive sans demander au stock ; le stock montre ce qu'il en
 * garde. Par lot, en une requête.
 */
export abstract class ArchivedVariantsReader {
  /** Un SKU d'un produit en service, ou inconnu, n'a pas d'entrée. */
  abstract archivedAmong(skus: readonly string[]): Promise<ReadonlyMap<string, NamedVariant>>;
}
