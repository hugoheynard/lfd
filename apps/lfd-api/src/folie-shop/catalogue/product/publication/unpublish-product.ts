import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { PublicationCheck } from "../application/publication-support.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";

export class UnpublishProductCommand {
  constructor(readonly productId: string) {}
}

/**
 * **Sort le produit de la boutique** (`plan-catalogue.md`, § 5.7) : une
 * pause, il redevient brouillon et se republie quand on veut. Refusé sur un
 * produit qui n'est pas en ligne (409).
 */
@CommandHandler(UnpublishProductCommand)
export class UnpublishProductHandler implements ICommandHandler<UnpublishProductCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: UnpublishProductCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, async (product) => {
      product.publication.unpublish();
      const category = await this.publication.requirementsOf(product);
      const count = product.variants.filter((variant) => variant.status === "active").length;
      return changed([
        productFact(product, PRODUCT_FACTS.unpublished, {
          slug: product.address.slug,
          category: category.name,
          count,
        }),
      ]);
    });
  }
}
