import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { ListedReferenceStatus } from "../../../shared/domain/reference-status.js";
import { ColourReader, type ColourView } from "../domain/ports/colour.reader.js";

/** Les couleurs en service, ou celles de l'onglet « Archivées ». Jamais les supprimées. */
export class ListColoursQuery {
  constructor(readonly status: ListedReferenceStatus) {}
}

@QueryHandler(ListColoursQuery)
export class ListColoursHandler implements IQueryHandler<ListColoursQuery, readonly ColourView[]> {
  constructor(private readonly reader: ColourReader) {}

  execute(query: ListColoursQuery): Promise<readonly ColourView[]> {
    return this.reader.list(query.status);
  }
}
