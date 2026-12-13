import type { ReferenceStatus } from "../../../shared/domain/reference-status.js";

/**
 * Ce qu'il faut savoir d'une catégorie pour ranger une autre catégorie sous
 * elle : son état, et la chaîne de ses ancêtres. Un **fait** apporté à
 * l'agrégat, qui décide (`plan-catalogue.md`, § 5.3).
 */
export interface CategoryParent {
  readonly id: string;
  /** Le nom français, pour le message d'un refus. */
  readonly name: string;
  readonly status: ReferenceStatus;
  /** Ses ancêtres, de son propre parent jusqu'à la racine ; vide pour une racine. */
  readonly ancestorIds: readonly string[];
}

/**
 * Le port de lecture de l'arbre au service des gestes qui rangent une
 * catégorie (déclarer, déplacer, restaurer). Étroit (ISP) : ni la liste, ni
 * l'agrégat.
 */
export abstract class CategoryLineage {
  /**
   * La catégorie et ses ancêtres, supprimées comprises (l'agrégat les
   * refuse) ; `null` si l'identifiant ne désigne aucune catégorie.
   */
  abstract parentOf(id: string): Promise<CategoryParent | null>;
}
