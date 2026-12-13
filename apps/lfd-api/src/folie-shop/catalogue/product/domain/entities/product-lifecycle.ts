import {
  ProductArchivedError,
  ProductCategoryNotActiveError,
  ProductNotArchivedError,
  ProductNotFoundError,
} from "../errors/product-errors.js";
import {
  ProductNotPublishableError,
  ProductNotPublishedError,
  ProductPublishedError,
} from "../errors/publication-errors.js";
import type { ProductCategoryFacts } from "../ports/product-categories.js";
import type { PublicationGap } from "../services/publication-gaps.js";
import type { ProductStatus } from "./product-snapshot.js";

/**
 * **Le cycle de vie d'un produit** (`plan-catalogue.md`, § 5.7) : brouillon,
 * en ligne, archivé, supprimé — et la question que tout autre geste lui pose,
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
   * Met le brouillon en ligne, si la règle de publication ne trouve rien à
   * redire (§ 5.6).
   *
   * @param gaps ce que la règle trouve au produit, calculé par lui.
   * @throws {ProductNotPublishableError} la liste des manques.
   * @returns `false` s'il l'était déjà.
   */
  publish(name: string, gaps: readonly PublicationGap[]): boolean {
    this.assertEditable(name);
    if (this.current === "published") {
      return false;
    }
    if (gaps.length > 0) {
      throw new ProductNotPublishableError(name, gaps);
    }
    this.current = "published";
    return true;
  }

  /**
   * Une pause : le produit sort de la boutique et redevient brouillon, dans
   * le catalogue courant ; il se republie quand on veut (§ 5.7).
   *
   * @throws {ProductNotPublishedError} un produit qui n'est pas en ligne.
   */
  unpublish(name: string): void {
    this.assertNotDeleted();
    if (this.current !== "published") {
      throw new ProductNotPublishedError(name);
    }
    this.current = "draft";
  }

  /**
   * Fin de vie : le produit sort du catalogue courant.
   *
   * @throws {ProductPublishedError} un produit en ligne : il se dépublie d'abord (§ 5.7).
   * @returns `false` s'il l'était déjà.
   */
  archive(name: string): boolean {
    if (this.current === "archived") {
      return false;
    }
    this.assertEditable(name);
    if (this.current === "published") {
      throw new ProductPublishedError(name);
    }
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
