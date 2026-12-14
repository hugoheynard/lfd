import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { COLLECTION_FACTS } from "../domain/collection-facts.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { changeCollection } from "./collection-support.js";

export class RestoreCollectionCommand {
  constructor(readonly collectionId: string) {}
}

/** Remet en service une collection archivée, ses produits à leur place. Restaurer une collection en service ne fait rien. */
@CommandHandler(RestoreCollectionCommand)
export class RestoreCollectionHandler implements ICommandHandler<RestoreCollectionCommand, void> {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RestoreCollectionCommand): Promise<void> {
    const writing = { collections: this.collections, journal: this.journal, uow: this.uow };
    return changeCollection(writing, command.collectionId, (collection) => {
      return collection.restore() ? { type: COLLECTION_FACTS.restored } : null;
    });
  }
}
