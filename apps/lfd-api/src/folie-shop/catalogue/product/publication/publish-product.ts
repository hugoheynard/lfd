import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { PublicationCheck } from "../application/publication-support.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";

export class PublishProductCommand {
  constructor(readonly productId: string) {}
}

/**
 * **Met le produit en ligne** (`plan-catalogue.md`, § 5.6) : la règle de
 * publication est confrontée au gabarit de sa catégorie, lu dans la
 * transaction ; un seul manque et rien ne change (409, chaque manque nommé).
 * Republier un produit en ligne ne fait rien.
 *
 * Le fait dit l'adresse, la catégorie et les déclinaisons mises en vente :
 * l'analytics et la boutique les liront sans relire le catalogue (§ 6).
 */
@CommandHandler(PublishProductCommand)
export class PublishProductHandler implements ICommandHandler<PublishProductCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: PublishProductCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, async (product) => {
      const facts = await this.publication.factsFor(product);
      if (!product.publication.publish(facts)) {
        return changed([]);
      }
      const skus = product.variants
        .filter((variant) => variant.status === "active")
        .map((variant) => variant.sku);
      return changed([
        productFact(product, PRODUCT_FACTS.published, {
          slug: product.address.slug,
          category: facts.category.name,
          count: skus.length,
          skus,
        }),
      ]);
    });
  }
}
