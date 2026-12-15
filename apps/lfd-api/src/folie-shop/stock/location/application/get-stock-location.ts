import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StockLocationNotFoundError } from "../domain/errors/location-errors.js";
import {
  StockLocationReader,
  type StockLocationView,
} from "../domain/ports/stock-location.reader.js";

/** Un emplacement et ses adresses ; 404 s'il n'existe pas. */
export class GetStockLocationQuery {
  constructor(readonly locationId: string) {}
}

@QueryHandler(GetStockLocationQuery)
export class GetStockLocationHandler implements IQueryHandler<
  GetStockLocationQuery,
  StockLocationView
> {
  constructor(private readonly reader: StockLocationReader) {}

  async execute(query: GetStockLocationQuery): Promise<StockLocationView> {
    const view = await this.reader.one(query.locationId);
    if (view === null) {
      throw new StockLocationNotFoundError(query.locationId);
    }
    return view;
  }
}
