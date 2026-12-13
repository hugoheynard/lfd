import type { VariantAxis } from "../../../category/domain/value-objects/category-template.js";
import type { Parcel } from "../../../shared/domain/parcel.js";
import type { AxisFacts } from "./product-axis-sources.js";

/**
 * Ce que la catégorie d'un produit exige pour qu'il soit en ligne : son
 * gabarit (`plan-catalogue.md`, § 5.3), lu au moment du geste. Un fait
 * apporté ; c'est la règle de publication qui décide.
 */
export interface CategoryRequirements {
  readonly id: string;
  /** Le nom français, pour les manques et pour le journal. */
  readonly name: string;
  readonly requiredAxes: readonly VariantAxis[];
  readonly requiresComposition: boolean;
  /** Le colis que reprend une déclinaison qui n'a pas le sien ; `null` : aucun. */
  readonly defaultParcel: Parcel | null;
}

/** Tout ce que la règle de publication confronte au produit, hors du produit lui-même. */
export interface PublicationFacts {
  readonly category: CategoryRequirements;
  /** Les noms des couleurs, pour dire en clair celles qui manquent d'image. */
  readonly axes: AxisFacts;
}

/**
 * Le port de lecture du gabarit d'une catégorie au service de la
 * publication. Étroit (ISP) : ni l'arbre, ni l'adresse, ni l'état de la
 * catégorie — ce que `ProductCategories` dit déjà pour ranger un produit.
 *
 * Changer le gabarit d'une catégorie ne dépublie rien (§ 5.3) : la règle se
 * lit ici au geste suivant, et un produit en ligne garde ce qu'il avait.
 */
export abstract class PublicationRequirements {
  /** Le gabarit de la catégorie, supprimées comprises, ou `null` si l'identifiant ne désigne rien. */
  abstract of(categoryId: string): Promise<CategoryRequirements | null>;
}
