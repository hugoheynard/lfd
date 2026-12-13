/**
 * Ce qu'une catégorie contient encore de vivant au moment de l'archiver —
 * un fait apporté à `Category.archive()`, qui décide (`plan-catalogue.md`,
 * § 5.3 et § 5.7).
 */
export interface CategoryContents {
  /** Les sous-catégories directes en service. */
  readonly activeSubcategories: number;
  /** Les produits rangés directement dans la catégorie et non archivés (brouillon ou en ligne). */
  readonly activeProducts: number;
}

/** Le port de lecture qui sert `archive()`. Étroit (ISP). */
export abstract class CategoryContentsReader {
  abstract contentsOf(categoryId: string): Promise<CategoryContents>;
}
