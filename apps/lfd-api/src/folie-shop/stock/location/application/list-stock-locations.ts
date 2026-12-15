import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { StockStatus } from "../domain/entities/stock-location.js";
import {
  StockLocationReader,
  type StockLocationView,
} from "../domain/ports/stock-location.reader.js";

/** Les emplacements en service, ou archivés. */
export class ListStockLocationsQuery {
  constructor(readonly status: StockStatus) {}
}

@QueryHandler(ListStockLocationsQuery)
export class ListStockLocationsHandler implements IQueryHandler<
  ListStockLocationsQuery,
  readonly StockLocationView[]
> {
  constructor(private readonly reader: StockLocationReader) {}

  execute(query: ListStockLocationsQuery): Promise<readonly StockLocationView[]> {
    return this.reader.list(query.status);
  }
}
