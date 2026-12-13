/**
 * Ce qu'une catégorie contient encore de vivant au moment de l'archiver —
 * un fait apporté à `Category.archive()`, qui décide.
 *
 * À partir de C4, s'y ajoutent les **produits non archivés** qui y sont
 * rangés (`plan-catalogue.md`, § 5.3 et § 5.7) : ils n'existent pas encore,
 * le champ n'est donc pas déclaré.
 */
export interface CategoryContents {
  /** Les sous-catégories directes en service. */
  readonly activeSubcategories: number;
}

/** Le port de lecture qui sert `archive()`. Étroit (ISP). */
export abstract class CategoryContentsReader {
  abstract contentsOf(categoryId: string): Promise<CategoryContents>;
}
