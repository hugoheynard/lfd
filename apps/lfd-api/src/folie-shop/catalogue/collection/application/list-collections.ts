import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { ListedReferenceStatus } from "../../shared/domain/reference-status.js";
import { CollectionReader, type CollectionSummaryView } from "../domain/ports/collection.reader.js";

/** Les collections en service, ou celles de l'onglet « Archivées ». Jamais les supprimées. */
export class ListCollectionsQuery {
  constructor(readonly status: ListedReferenceStatus) {}
}

@QueryHandler(ListCollectionsQuery)
export class ListCollectionsHandler implements IQueryHandler<
  ListCollectionsQuery,
  readonly CollectionSummaryView[]
> {
  constructor(private readonly reader: CollectionReader) {}

  execute(query: ListCollectionsQuery): Promise<readonly CollectionSummaryView[]> {
    return this.reader.list(query.status);
  }
}
