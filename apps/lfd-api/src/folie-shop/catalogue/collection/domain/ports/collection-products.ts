import type { ProductStatus } from "../../../product/domain/entities/product-snapshot.js";

/** Ce que la collection sait d'un produit qu'on lui confie : un fait apporté, l'agrégat décide. */
export interface CollectionProductFacts {
  readonly id: string;
  /** Le nom français, pour un refus et pour le journal. */
  readonly name: string;
  readonly status: ProductStatus;
}

/**
 * Le port de lecture des produits au service de la collection. Étroit (ISP) :
 * l'état d'un produit, rien de ses déclinaisons. La collection référence ses
 * produits par identifiant (`plan-catalogue.md`, § 5.11) ; elle ne les charge pas.
 */
export abstract class CollectionProducts {
  /** Le produit, supprimés compris (la collection les refuse), ou `null`. */
  abstract factsOf(id: string): Promise<CollectionProductFacts | null>;
}
