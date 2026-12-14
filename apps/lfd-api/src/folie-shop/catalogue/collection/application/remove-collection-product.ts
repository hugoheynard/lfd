import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { COLLECTION_FACTS } from "../domain/collection-facts.js";
import { CollectionProducts } from "../domain/ports/collection-products.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { changeCollection, requireProductFacts } from "./collection-support.js";

export class RemoveCollectionProductCommand {
  constructor(
    readonly collectionId: string,
    readonly productId: string,
  ) {}
}

/**
 * Sort un produit de la collection ; l'agrégat refuse un produit absent. Le
 * produit est lu pour que le journal le nomme.
 */
@CommandHandler(RemoveCollectionProductCommand)
export class RemoveCollectionProductHandler implements ICommandHandler<
  RemoveCollectionProductCommand,
  void
> {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly products: CollectionProducts,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RemoveCollectionProductCommand): Promise<void> {
    const writing = { collections: this.collections, journal: this.journal, uow: this.uow };
    return changeCollection(writing, command.collectionId, async (collection) => {
      collection.removeProduct(command.productId);
      const product = await requireProductFacts(this.products, command.productId);
      return {
        type: COLLECTION_FACTS.productRemoved,
        details: { productId: product.id, product: product.name },
      };
    });
  }
}
