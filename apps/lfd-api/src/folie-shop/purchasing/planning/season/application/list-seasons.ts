import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { SeasonStatus } from "../domain/entities/season.js";
import { SeasonReader, type SeasonSummary } from "../domain/ports/season.reader.js";

export class ListSeasonsQuery {
  constructor(readonly status: SeasonStatus) {}
}

/** Les saisons d'un statut, la vente la plus tardive d'abord. */
@QueryHandler(ListSeasonsQuery)
export class ListSeasonsHandler implements IQueryHandler<
  ListSeasonsQuery,
  readonly SeasonSummary[]
> {
  constructor(private readonly seasons: SeasonReader) {}

  execute({ status }: ListSeasonsQuery): Promise<readonly SeasonSummary[]> {
    return this.seasons.list(status);
  }
}
