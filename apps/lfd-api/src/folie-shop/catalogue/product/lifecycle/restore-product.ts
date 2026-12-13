import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { CategoryTreeLock } from "../../category/domain/ports/category-tree-lock.js";
import {
  changed,
  changeProduct,
  productFact,
  requireCategory,
  underCategoryLock,
} from "../application/product-support.js";
import { ProductCategories } from "../domain/ports/product-categories.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";

export class RestoreProductCommand {
  constructor(readonly productId: string) {}
}

/**
 * Remet un produit archivé en brouillon, jamais en ligne (§ 5.7). Sa
 * catégorie se lit sous le verrou de l'arbre et le produit refuse si elle
 * est archivée : il y redeviendrait vivant sans qu'elle le sache. Un produit
 * qui n'est pas archivé ne bouge pas.
 */
@CommandHandler(RestoreProductCommand)
export class RestoreProductHandler implements ICommandHandler<RestoreProductCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: ProductCategories,
    private readonly lock: CategoryTreeLock,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: RestoreProductCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return underCategoryLock(this.uow, this.lock, () =>
      changeProduct(writing, command.productId, async (product) => {
        const category = await requireCategory(this.categories, product.categoryId);
        return changed(
          product.restore(category) ? [productFact(product, PRODUCT_FACTS.restored)] : [],
        );
      }),
    );
  }
}
