import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../shared/domain/localized-text.js";
import { COLLECTION_FACTS } from "../domain/collection-facts.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { changeCollection } from "./collection-support.js";

export class RenameCollectionCommand {
  constructor(
    readonly collectionId: string,
    readonly name: LocalizedInput,
  ) {}
}

/** Renomme la collection ; le même nom ne s'écrit pas. */
@CommandHandler(RenameCollectionCommand)
export class RenameCollectionHandler implements ICommandHandler<RenameCollectionCommand, void> {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RenameCollectionCommand): Promise<void> {
    const writing = { collections: this.collections, journal: this.journal, uow: this.uow };
    return changeCollection(writing, command.collectionId, (collection) => {
      const before = collection.name.fr;
      if (!collection.rename(command.name)) {
        return null;
      }
      return { type: COLLECTION_FACTS.renamed, details: { from: before, to: collection.name.fr } };
    });
  }
}
