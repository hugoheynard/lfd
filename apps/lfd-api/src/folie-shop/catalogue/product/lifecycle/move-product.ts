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

export class MoveProductCommand {
  constructor(
    readonly productId: string,
    readonly categoryId: string,
  ) {}
}

/**
 * Range le produit dans une autre catégorie. La catégorie se lit sous le
 * verrou de l'arbre, pris en premier : elle ne s'archive pas pendant le
 * geste. Le produit refuse une catégorie archivée ou supprimée.
 */
@CommandHandler(MoveProductCommand)
export class MoveProductHandler implements ICommandHandler<MoveProductCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: ProductCategories,
    private readonly lock: CategoryTreeLock,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: MoveProductCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return underCategoryLock(this.uow, this.lock, () =>
      changeProduct(writing, command.productId, async (product) => {
        const target = await requireCategory(this.categories, command.categoryId);
        const from = await requireCategory(this.categories, product.categoryId);
        if (!product.placement.moveTo(target)) {
          return changed([]);
        }
        return changed([
          productFact(product, PRODUCT_FACTS.moved, { from: from.name, to: target.name }),
        ]);
      }),
    );
  }
}
