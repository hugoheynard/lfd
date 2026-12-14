import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { LocalizedInput } from "../../shared/domain/localized-text.js";
import { COLLECTION_FACTS, COLLECTION_SUBJECT } from "../domain/collection-facts.js";
import { Collection } from "../domain/entities/collection.js";
import { CollectionSlugHolders } from "../domain/ports/collection-slug-holders.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";
import { assertSlugFree } from "./collection-support.js";

export interface DeclareCollectionPayload {
  readonly name: LocalizedInput;
  readonly slug: string;
}

export class DeclareCollectionCommand {
  constructor(
    readonly payload: DeclareCollectionPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Déclare une collection, vide et en service, et rend son identifiant.
 * L'adresse est vérifiée libre avant l'écriture ; le double clic est tenu par
 * la clé d'intention, scellée dans la transaction.
 */
@CommandHandler(DeclareCollectionCommand)
export class DeclareCollectionHandler implements ICommandHandler<DeclareCollectionCommand, string> {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly slugs: CollectionSlugHolders,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DeclareCollectionCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.collection.declare",
        subject: intentSubject("folie-shop-collection", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.declare(command.payload, seal),
    );
  }

  private async declare(
    payload: DeclareCollectionPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const collection = Collection.declare({
      id: this.ids.next(),
      name: payload.name,
      slug: payload.slug,
    });
    return this.uow.run(async () => {
      await assertSlugFree(this.slugs, collection);
      await this.collections.save(collection);
      await this.journal.append({
        type: COLLECTION_FACTS.declared,
        subjectType: COLLECTION_SUBJECT,
        subjectId: collection.id,
        payload: { subjectLabel: collection.name.fr, slug: collection.slug },
      });
      await seal(collection.id);
      return collection.id;
    });
  }
}
