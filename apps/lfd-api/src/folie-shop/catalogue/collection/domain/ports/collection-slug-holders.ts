import type { CollectionSlugHolder } from "../services/collection-slug.js";

/**
 * Le port de lecture qui sert l'unicité de l'adresse : « quelle collection
 * tient — ou a tenu — cette adresse ? », supprimées comprises. L'espace est
 * celui des collections seulement : l'unicité vaut par type de page.
 */
export abstract class CollectionSlugHolders {
  abstract holderOf(slug: string): Promise<CollectionSlugHolder | null>;
}
