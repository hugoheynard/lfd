import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { COLLECTION_FACTS } from "../domain/collection-facts.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { changeCollection } from "./collection-support.js";

export class ArchiveCollectionCommand {
  constructor(readonly collectionId: string) {}
}

/** Archive la collection : elle sort de la boutique, ses produits gardent leur place. Archiver une collection archivée ne fait rien. */
@CommandHandler(ArchiveCollectionCommand)
export class ArchiveCollectionHandler implements ICommandHandler<ArchiveCollectionCommand, void> {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ArchiveCollectionCommand): Promise<void> {
    const writing = { collections: this.collections, journal: this.journal, uow: this.uow };
    return changeCollection(writing, command.collectionId, (collection) => {
      return collection.archive() ? { type: COLLECTION_FACTS.archived } : null;
    });
  }
}
