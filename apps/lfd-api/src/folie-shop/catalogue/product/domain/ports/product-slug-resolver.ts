import type { ProductSlugResolution } from "../services/product-slug.js";

/**
 * **Ce que le catalogue sait répondre d'une adresse de produit** : la page
 * d'un produit en ligne, ou la redirection permanente d'une ancienne adresse
 * vers la courante (`plan-catalogue.md`, § 5.9, `resolveProductSlug`). Une
 * lecture, distincte de `ProductSlugHolders` qui sert l'unicité (ISP) ;
 * préparée pour la lecture publiée de la boutique (§ 6, lot C8).
 */
export abstract class ProductSlugResolver {
  /** `null` : adresse inconnue, ou produit qui n'est pas en ligne. */
  abstract resolve(slug: string): Promise<ProductSlugResolution | null>;
}
