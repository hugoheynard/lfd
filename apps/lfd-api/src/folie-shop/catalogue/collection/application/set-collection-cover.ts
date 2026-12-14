import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { ProductImageLibrary } from "../../product/domain/ports/product-image-library.js";
import { COLLECTION_FACTS } from "../domain/collection-facts.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { assertCoverKnown, changeCollection } from "./collection-support.js";

export class SetCollectionCoverCommand {
  constructor(
    readonly collectionId: string,
    /** L'URL de la médiathèque ; `null` : plus de couverture. */
    readonly url: string | null,
  ) {}
}

/**
 * Pose l'image de couverture de la collection. Elle doit être déposée à la
 * médiathèque, comme toute image du catalogue (§ 5.8) ; la question part
 * avant d'ouvrir la collection.
 */
@CommandHandler(SetCollectionCoverCommand)
export class SetCollectionCoverHandler implements ICommandHandler<SetCollectionCoverCommand, void> {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly library: ProductImageLibrary,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetCollectionCoverCommand): Promise<void> {
    await assertCoverKnown(this.library, command.url);
    const writing = { collections: this.collections, journal: this.journal, uow: this.uow };
    await changeCollection(writing, command.collectionId, (collection) => {
      const before = collection.coverUrl;
      if (!collection.setCover(command.url)) {
        return null;
      }
      return {
        type: COLLECTION_FACTS.coverChanged,
        details: { from: before, to: collection.coverUrl },
      };
    });
  }
}
