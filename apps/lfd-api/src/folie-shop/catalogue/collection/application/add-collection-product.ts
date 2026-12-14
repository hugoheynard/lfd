import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { COLLECTION_FACTS } from "../domain/collection-facts.js";
import { CollectionProducts } from "../domain/ports/collection-products.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { changeCollection, requireProductFacts } from "./collection-support.js";

export class AddCollectionProductCommand {
  constructor(
    readonly collectionId: string,
    readonly productId: string,
    /** 0 : en tête ; absente : en dernier. */
    readonly position: number | undefined,
  ) {}
}

/**
 * Met un produit dans la collection. Le produit est lu et apporté à
 * l'agrégat, qui refuse un produit supprimé ou déjà présent ; un identifiant
 * inconnu est un 404.
 */
@CommandHandler(AddCollectionProductCommand)
export class AddCollectionProductHandler implements ICommandHandler<
  AddCollectionProductCommand,
  void
> {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly products: CollectionProducts,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: AddCollectionProductCommand): Promise<void> {
    const writing = { collections: this.collections, journal: this.journal, uow: this.uow };
    return changeCollection(writing, command.collectionId, async (collection) => {
      const product = await requireProductFacts(this.products, command.productId);
      const position = collection.addProduct(product, command.position);
      return {
        type: COLLECTION_FACTS.productAdded,
        details: { productId: product.id, product: product.name, position },
      };
    });
  }
}
