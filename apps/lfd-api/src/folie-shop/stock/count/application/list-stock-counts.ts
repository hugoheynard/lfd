import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { CountStatus } from "../domain/entities/count-state.js";
import { StockCountReader, type CountRecord } from "../domain/ports/stock-count.reader.js";

/** Au plus autant d'inventaires dans une liste : les plus récents. */
const LIST_LIMIT = 200;

export class ListStockCountsQuery {
  constructor(readonly statuses: readonly CountStatus[]) {}
}

@QueryHandler(ListStockCountsQuery)
export class ListStockCountsHandler implements IQueryHandler<
  ListStockCountsQuery,
  readonly CountRecord[]
> {
  constructor(private readonly counts: StockCountReader) {}

  execute({ statuses }: ListStockCountsQuery): Promise<readonly CountRecord[]> {
    return this.counts.list(statuses, LIST_LIMIT);
  }
}
