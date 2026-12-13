import type { ProductCategoryFacts } from "../ports/product-categories.js";
import { assertCategoryActive } from "./product-lifecycle.js";

/**
 * L'état que le produit garde pour son classement. Mutable, et seulement par
 * {@link ProductPlacement} : le produit le tient, le délégué le change.
 */
export interface PlacementState {
  categoryId: string;
}

/** Celui de qui le classement dépend : le produit et son état. */
export interface PlacementOwner {
  /** @throws {ProductArchivedError | ProductNotFoundError} */
  assertEditable(): void;
}

/**
 * **Où le produit est rangé** (`plan-catalogue.md`, § 5.4) : sa catégorie.
 * Le délégué du produit, comme `ProductAddress`. La catégorie lui est
 * APPORTÉE, lue sous le verrou de l'arbre par le geste ; sur un produit en
 * ligne, le nouveau gabarit passe par la garde de publication
 * (`ProductPublication.assertKept`).
 */
export class ProductPlacement {
  constructor(
    private readonly state: PlacementState,
    private readonly owner: PlacementOwner,
  ) {}

  /**
   * Range le produit dans une autre catégorie.
   *
   * @throws {ProductCategoryNotActiveError} une catégorie archivée ou supprimée.
   * @returns `false` s'il y est déjà.
   */
  moveTo(category: ProductCategoryFacts): boolean {
    this.owner.assertEditable();
    if (category.id === this.state.categoryId) {
      return false;
    }
    assertCategoryActive(category);
    this.state.categoryId = category.id;
    return true;
  }
}
