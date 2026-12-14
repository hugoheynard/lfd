import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { COLLECTION_FACTS } from "../domain/collection-facts.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { changeCollection } from "./collection-support.js";

export class ReorderCollectionProductsCommand {
  constructor(
    readonly collectionId: string,
    readonly productIds: readonly string[],
  ) {}
}

/**
 * Range les produits de la collection dans l'ordre choisi — tous, une fois
 * chacun (`Collection.reorder`). Le même ordre renvoyé ne s'écrit pas.
 */
@CommandHandler(ReorderCollectionProductsCommand)
export class ReorderCollectionProductsHandler implements ICommandHandler<
  ReorderCollectionProductsCommand,
  void
> {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ReorderCollectionProductsCommand): Promise<void> {
    const writing = { collections: this.collections, journal: this.journal, uow: this.uow };
    return changeCollection(writing, command.collectionId, (collection) =>
      collection.reorder(command.productIds)
        ? {
            type: COLLECTION_FACTS.reordered,
            details: {
              productIds: [...collection.productIds],
              count: collection.productIds.length,
            },
          }
        : null,
    );
  }
}
