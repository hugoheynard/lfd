import {
  ProductArchivedError,
  ProductCategoryNotActiveError,
  ProductNotArchivedError,
  ProductNotFoundError,
} from "../errors/product-errors.js";
import type { ProductCategoryFacts } from "../ports/product-categories.js";
import type { ProductStatus } from "./product-snapshot.js";

/**
 * **Le cycle de vie d'un produit** (`plan-catalogue.md`, § 5.7) : brouillon,
 * archivé, supprimé — et la question que tout autre geste lui pose,
 * « peut-on encore le modifier ? ». Interne au produit, qui lui donne son
 * identifiant et son nom pour les refus.
 *
 * Un produit archivé refuse toute modification sauf la restauration ; un
 * supprimé n'existe plus pour aucun geste (404). Aucune ligne n'est détruite.
 */
export class ProductLifecycle {
  constructor(
    private readonly productId: string,
    private current: ProductStatus,
  ) {}

  get status(): ProductStatus {
    return this.current;
  }

  /**
   * Fin de vie : le produit sort du catalogue courant.
   *
   * Rien de plus à refuser tant qu'aucun produit n'est en ligne : au lot C6,
   * un produit `published` refusera ici (« il se dépublie d'abord », § 5.7).
   *
   * @returns `false` s'il l'était déjà.
   */
  archive(name: string): boolean {
    if (this.current === "archived") {
      return false;
    }
    this.assertEditable(name);
    this.current = "archived";
    return true;
  }

  /**
   * L'archivé revient en **brouillon**, jamais en ligne (§ 5.7).
   *
   * @throws {ProductCategoryNotActiveError} sa catégorie est archivée ou supprimée.
   * @returns `false` s'il n'était pas archivé (brouillon ou en ligne).
   */
  restore(category: ProductCategoryFacts): boolean {
    this.assertNotDeleted();
    if (this.current !== "archived") {
      return false;
    }
    assertCategoryActive(category);
    this.current = "draft";
    return true;
  }

  /** @throws {ProductNotArchivedError} un produit vivant : il s'archive d'abord. */
  delete(name: string): void {
    this.assertNotDeleted();
    if (this.current !== "archived") {
      throw new ProductNotArchivedError(name, "supprimer");
    }
    this.current = "deleted";
  }

  /** Brouillon ou en ligne : un archivé se restaure d'abord. */
  assertEditable(name: string): void {
    this.assertNotDeleted();
    if (this.current === "archived") {
      throw new ProductArchivedError(name);
    }
  }

  private assertNotDeleted(): void {
    if (this.current === "deleted") {
      throw new ProductNotFoundError(this.productId);
    }
  }
}

/** @throws {ProductCategoryNotActiveError} une catégorie archivée ou supprimée ne range plus rien. */
export function assertCategoryActive(category: ProductCategoryFacts): void {
  if (category.status !== "active") {
    throw new ProductCategoryNotActiveError(category.name, category.status);
  }
}
