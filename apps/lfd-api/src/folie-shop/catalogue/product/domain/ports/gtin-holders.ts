import type { Gtin } from "../value-objects/gtin.js";

/** La déclinaison qui porte un code-barres, de quoi la nommer dans un refus. */
export interface GtinHolder {
  readonly variantId: string;
  readonly sku: string;
  /** Le nom français de son produit. */
  readonly productName: string;
}

/**
 * Le port de lecture qui sert l'unicité du code-barres (`plan-catalogue.md`,
 * § 5.4) : « qui porte ce GTIN ? », dans tout le catalogue, parmi les
 * déclinaisons non supprimées. Le fait est apporté au produit, qui refuse ;
 * la base tient la même règle (`variant_gtin_key_key`) contre une saisie
 * concurrente.
 */
export abstract class GtinHolders {
  /** Comparé par la forme GTIN-14 (`Gtin.key`) : un UPC-A et son EAN-13 se trouvent. */
  abstract holderOf(gtin: Gtin): Promise<GtinHolder | null>;
}
