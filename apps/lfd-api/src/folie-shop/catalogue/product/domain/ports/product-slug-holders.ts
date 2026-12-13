import type { ProductSlugHolder } from "../services/product-slug.js";

/**
 * Le port de lecture qui sert l'unicité de l'adresse : « quel produit tient
 * — ou a tenu — cette adresse ? », supprimés compris. L'espace est celui des
 * produits seulement (`folie_shop.product_slug`) : l'unicité vaut par type de
 * page, et une catégorie a le sien.
 */
export abstract class ProductSlugHolders {
  abstract holderOf(slug: string): Promise<ProductSlugHolder | null>;
}
