import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";

export class SetDefaultVariantCommand {
  constructor(
    readonly productId: string,
    readonly variantId: string,
  ) {}
}

/** Choisit la déclinaison par défaut du produit ; une arrêtée est refusée. */
@CommandHandler(SetDefaultVariantCommand)
export class SetDefaultVariantHandler implements ICommandHandler<SetDefaultVariantCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: SetDefaultVariantCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, (product) => {
      const current = product.defaultVariantId;
      const before = current === null ? null : product.variant(current).sku;
      if (!product.setDefaultVariant(command.variantId)) {
        return changed([]);
      }
      const after = product.variant(command.variantId).sku;
      return changed([
        productFact(product, PRODUCT_FACTS.defaultVariantChanged, { from: before, to: after }),
      ]);
    });
  }
}
