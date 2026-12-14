import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { COLLECTION_FACTS } from "../domain/collection-facts.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { changeCollection } from "./collection-support.js";

export class ScheduleCollectionCommand {
  constructor(
    readonly collectionId: string,
    readonly startsAt: Date | null,
    readonly endsAt: Date | null,
  ) {}
}

/**
 * Programme l'affichage de la collection entre deux instants, chacun
 * facultatif. La boutique les comparera au `Clock` ; ici, seule la forme est
 * refusée (une fin qui ne vient pas après le début).
 */
@CommandHandler(ScheduleCollectionCommand)
export class ScheduleCollectionHandler implements ICommandHandler<ScheduleCollectionCommand, void> {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ScheduleCollectionCommand): Promise<void> {
    const writing = { collections: this.collections, journal: this.journal, uow: this.uow };
    return changeCollection(writing, command.collectionId, (collection) =>
      collection.schedule(command.startsAt, command.endsAt)
        ? {
            type: COLLECTION_FACTS.scheduled,
            details: {
              startsAt: command.startsAt?.toISOString() ?? null,
              endsAt: command.endsAt?.toISOString() ?? null,
            },
          }
        : null,
    );
  }
}
