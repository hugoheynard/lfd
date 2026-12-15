import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  StockDiscrepancyReader,
  type OpenDiscrepancy,
} from "../domain/ports/stock-discrepancy.reader.js";

export class ListOpenDiscrepanciesQuery {}

/** Les écarts que les ventes de boutique ont ouverts, et qui attendent un inventaire. */
@QueryHandler(ListOpenDiscrepanciesQuery)
export class ListOpenDiscrepanciesHandler implements IQueryHandler<
  ListOpenDiscrepanciesQuery,
  readonly OpenDiscrepancy[]
> {
  constructor(private readonly discrepancies: StockDiscrepancyReader) {}

  execute(): Promise<readonly OpenDiscrepancy[]> {
    return this.discrepancies.open();
  }
}
