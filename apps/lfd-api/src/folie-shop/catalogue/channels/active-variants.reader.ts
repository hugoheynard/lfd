import type { NamedVariant } from "./archived-variants.reader.js";

/** Une déclinaison active d'un produit en service. */
export interface ActiveVariant extends NamedVariant {
  /** Le produit est en ligne ; sinon, encore en préparation. */
  readonly productPublished: boolean;
}

/**
 * **Toutes les déclinaisons actives des produits non archivés**
 * (`plan-stock.md`, § 12) : ce à quoi le stock confronte ses soldes pour dire
 * ce qui n'en a pas. En une requête.
 */
export abstract class ActiveVariantsReader {
  /** Par SKU. */
  abstract all(): Promise<readonly ActiveVariant[]>;
}
