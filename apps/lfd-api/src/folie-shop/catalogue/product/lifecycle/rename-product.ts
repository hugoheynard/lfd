import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../shared/domain/localized-text.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";

export class RenameProductCommand {
  constructor(
    readonly productId: string,
    readonly name: LocalizedInput,
  ) {}
}

/** Renomme le produit. Le même nom renvoyé ne s'écrit pas. Ses SKU ne changent pas. */
@CommandHandler(RenameProductCommand)
export class RenameProductHandler implements ICommandHandler<RenameProductCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: RenameProductCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, (product) => {
      const before = product.name.fr;
      if (!product.rename(command.name)) {
        return changed([]);
      }
      return changed([
        productFact(product, PRODUCT_FACTS.renamed, { from: before, to: product.name.fr }),
      ]);
    });
  }
}
