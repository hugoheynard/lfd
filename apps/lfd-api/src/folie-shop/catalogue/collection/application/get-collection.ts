import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CollectionNotFoundError } from "../domain/errors/collection-errors.js";
import { CollectionReader, type CollectionView } from "../domain/ports/collection.reader.js";

export class GetCollectionQuery {
  constructor(readonly id: string) {}
}

/** Une collection et ses produits dans l'ordre choisi, ou 404 si elle n'existe pas ou a été supprimée. */
@QueryHandler(GetCollectionQuery)
export class GetCollectionHandler implements IQueryHandler<GetCollectionQuery, CollectionView> {
  constructor(private readonly reader: CollectionReader) {}

  async execute(query: GetCollectionQuery): Promise<CollectionView> {
    const collection = await this.reader.one(query.id);
    if (collection === null) {
      throw new CollectionNotFoundError(query.id);
    }
    return collection;
  }
}
