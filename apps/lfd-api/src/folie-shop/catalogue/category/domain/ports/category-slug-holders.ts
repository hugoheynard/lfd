import type { CategorySlugHolder } from "../services/category-slug.js";

/**
 * Le port de lecture qui sert l'unicité de l'adresse : « quelle catégorie
 * tient — ou a tenu — cette adresse ? », supprimées comprises. L'espace est
 * celui des catégories seulement : l'unicité vaut par type de page.
 */
export abstract class CategorySlugHolders {
  abstract holderOf(slug: string): Promise<CategorySlugHolder | null>;
}
