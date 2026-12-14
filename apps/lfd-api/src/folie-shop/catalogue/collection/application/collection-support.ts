import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../platform/journal/journal.js";
import type { ProductImageLibrary } from "../../product/domain/ports/product-image-library.js";
import { COLLECTION_SUBJECT } from "../domain/collection-facts.js";
import type { Collection } from "../domain/entities/collection.js";
import {
  CollectionNotFoundError,
  CollectionProductNotFoundError,
  UnknownCollectionCoverError,
} from "../domain/errors/collection-errors.js";
import type {
  CollectionProductFacts,
  CollectionProducts,
} from "../domain/ports/collection-products.js";
import type { CollectionSlugHolders } from "../domain/ports/collection-slug-holders.js";
import type { CollectionRepository } from "../domain/ports/collection.repository.js";
import { assertCollectionSlugFree } from "../domain/services/collection-slug.js";

/** La collection, ou 404 — une collection supprimée n'existe plus pour aucun geste. */
export async function requireCollection(
  collections: CollectionRepository,
  id: string,
): Promise<Collection> {
  const collection = await collections.load(id);
  if (collection === null || collection.status === "deleted") {
    throw new CollectionNotFoundError(id);
  }
  return collection;
}

/**
 * Le produit désigné, tel quel : un produit supprimé est rendu, c'est la
 * collection qui le refuse.
 *
 * @throws {CollectionProductNotFoundError} l'identifiant ne désigne aucun produit.
 */
export async function requireProductFacts(
  products: CollectionProducts,
  id: string,
): Promise<CollectionProductFacts> {
  const product = await products.factsOf(id);
  if (product === null) {
    throw new CollectionProductNotFoundError(id);
  }
  return product;
}

/**
 * Refuse l'adresse courante de la collection si une autre la tient ou l'a
 * tenue — le refus lisible, avant l'écriture ; la base reste le dernier mot.
 */
export async function assertSlugFree(
  holders: CollectionSlugHolders,
  collection: Collection,
): Promise<void> {
  assertCollectionSlugFree(collection.slug, await holders.holderOf(collection.slug), collection.id);
}

/**
 * La couverture doit être déposée à la médiathèque, comme toute image du
 * catalogue (`plan-catalogue.md`, § 5.8). La question part hors du verrou.
 *
 * @throws {UnknownCollectionCoverError}
 */
export async function assertCoverKnown(
  library: ProductImageLibrary,
  url: string | null,
): Promise<void> {
  if (url === null || url.trim().length === 0) {
    return;
  }
  const cited = url.trim();
  if (!(await library.known([cited])).has(cited)) {
    throw new UnknownCollectionCoverError(cited);
  }
}

/** Les ports qu'un geste de la collection traverse pour écrire. */
export interface CollectionWriting {
  readonly collections: CollectionRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

/** Ce qu'un geste rend : le fait à écrire, ou `null` quand rien n'a changé. */
export interface CollectionChange {
  readonly type: JournalFactType;
  readonly details?: Record<string, unknown>;
}

/**
 * Charge la collection (sa ligne verrouillée), la mute par `work`, puis
 * l'enregistre et inscrit son fait **dans la même transaction** : une panne
 * du journal annule le geste (`plan-catalogue.md`, § 6.1). Un geste qui ne
 * change rien n'écrit rien.
 */
export function changeCollection(
  writing: CollectionWriting,
  id: string,
  work: (collection: Collection) => Promise<CollectionChange | null> | CollectionChange | null,
): Promise<void> {
  return writing.uow.run(async () => {
    const collection = await requireCollection(writing.collections, id);
    const change = await work(collection);
    if (change === null) {
      return;
    }
    await writing.collections.save(collection);
    await writing.journal.append({
      type: change.type,
      subjectType: COLLECTION_SUBJECT,
      subjectId: collection.id,
      payload: { subjectLabel: collection.name.fr, ...change.details },
    });
  });
}
