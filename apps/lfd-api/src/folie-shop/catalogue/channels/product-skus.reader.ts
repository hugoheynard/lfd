/**
 * **Les déclinaisons en service d'un produit** (`plan-stock.md`, § 10.1) : le
 * stock pose un seuil pour un produit entier, toutes ses tailles comprises.
 */
export abstract class ProductSkusReader {
  /** Les SKU actifs, par SKU ; vide pour un produit inconnu ou archivé. */
  abstract activeSkusOf(productId: string): Promise<readonly string[]>;
}
