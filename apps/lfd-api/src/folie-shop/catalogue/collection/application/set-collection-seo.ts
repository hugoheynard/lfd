import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../shared/domain/localized-text.js";
import { COLLECTION_FACTS } from "../domain/collection-facts.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { changeCollection } from "./collection-support.js";

export class SetCollectionSeoCommand {
  constructor(
    readonly collectionId: string,
    readonly title: LocalizedInput | null,
    readonly description: LocalizedInput | null,
  ) {}
}

/** Pose le titre et la description de la page pour les moteurs de recherche. */
@CommandHandler(SetCollectionSeoCommand)
export class SetCollectionSeoHandler implements ICommandHandler<SetCollectionSeoCommand, void> {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: SetCollectionSeoCommand): Promise<void> {
    const writing = { collections: this.collections, journal: this.journal, uow: this.uow };
    return changeCollection(writing, command.collectionId, (collection) =>
      collection.setSeo(command.title, command.description)
        ? { type: COLLECTION_FACTS.seoChanged }
        : null,
    );
  }
}
