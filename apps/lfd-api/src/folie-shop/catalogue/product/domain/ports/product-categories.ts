import type { ReferenceStatus } from "../../../shared/domain/reference-status.js";

/** Ce que le produit sait de la catégorie qui le range : un fait apporté, l'agrégat décide. */
export interface ProductCategoryFacts {
  readonly id: string;
  /** Le nom français, pour un refus et pour le journal. */
  readonly name: string;
  readonly status: ReferenceStatus;
}

/**
 * Le port de lecture des catégories au service du produit. Étroit (ISP) :
 * l'état d'une catégorie, rien de son arbre. Lu sous le verrou de l'arbre
 * (`CategoryTreeLock`) par les gestes qui rangent un produit : personne
 * n'archive la catégorie entre cette lecture et l'écriture.
 */
export abstract class ProductCategories {
  /** La catégorie, supprimées comprises (le produit les refuse), ou `null`. */
  abstract placementOf(id: string): Promise<ProductCategoryFacts | null>;
}
