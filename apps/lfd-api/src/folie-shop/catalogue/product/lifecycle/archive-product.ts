import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { changed, changeProduct, productFact } from "../application/product-support.js";
import { ProductRepository } from "../domain/ports/product.repository.js";
import { PublicationCheck } from "../application/publication-support.js";
import { PRODUCT_FACTS } from "../domain/product-facts.js";

export class ArchiveProductCommand {
  constructor(readonly productId: string) {}
}

/**
 * Archive le produit : il sort du catalogue courant. Archiver un archivé ne
 * fait rien. Le catalogue ne connaît pas le stock et ne refuse donc pas un
 * reliquat (§ 5.7) : le stock écoutera le fait.
 */
@CommandHandler(ArchiveProductCommand)
export class ArchiveProductHandler implements ICommandHandler<ArchiveProductCommand, void> {
  constructor(
    private readonly products: ProductRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly publication: PublicationCheck,
  ) {}

  execute(command: ArchiveProductCommand): Promise<void> {
    const writing = {
      products: this.products,
      journal: this.journal,
      uow: this.uow,
      publication: this.publication,
    };
    return changeProduct(writing, command.productId, (product) =>
      changed(product.archive() ? [productFact(product, PRODUCT_FACTS.archived)] : []),
    );
  }
}
