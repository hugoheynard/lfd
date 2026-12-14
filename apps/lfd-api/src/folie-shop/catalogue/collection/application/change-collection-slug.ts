import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { COLLECTION_FACTS } from "../domain/collection-facts.js";
import { CollectionSlugHolders } from "../domain/ports/collection-slug-holders.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { assertSlugFree, changeCollection } from "./collection-support.js";

export class ChangeCollectionSlugCommand {
  constructor(
    readonly collectionId: string,
    readonly slug: string,
  ) {}
}

/**
 * Change l'adresse de la page de la collection. L'ancienne reste à elle et
 * redirigera (`plan-catalogue.md`, § 5.9) ; une adresse tenue ou tenue jadis
 * par une autre collection, même supprimée, est refusée.
 */
@CommandHandler(ChangeCollectionSlugCommand)
export class ChangeCollectionSlugHandler implements ICommandHandler<
  ChangeCollectionSlugCommand,
  void
> {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly slugs: CollectionSlugHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ChangeCollectionSlugCommand): Promise<void> {
    const writing = { collections: this.collections, journal: this.journal, uow: this.uow };
    return changeCollection(writing, command.collectionId, async (collection) => {
      const before = collection.slug;
      if (!collection.changeSlug(command.slug)) {
        return null;
      }
      await assertSlugFree(this.slugs, collection);
      return {
        type: COLLECTION_FACTS.slugChanged,
        details: { from: before, to: collection.slug },
      };
    });
  }
}
