import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import {
  StockDiscrepancyReader,
  type OpenDiscrepancy,
} from "../domain/ports/stock-discrepancy.reader.js";

export class ListOpenDiscrepanciesQuery {}

/** Les écarts que les ventes de boutique ont ouverts, et qui attendent un inventaire. */
@QueryHandler(ListOpenDiscrepanciesQuery)
export class ListOpenDiscrepanciesHandler implements IQueryHandler<
  ListOpenDiscrepanciesQuery,
  readonly Labelled<OpenDiscrepancy>[]
> {
  constructor(
    private readonly discrepancies: StockDiscrepancyReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute(): Promise<readonly Labelled<OpenDiscrepancy>[]> {
    const open = await this.discrepancies.open();
    return open.map(await articleLabeller(this.catalogue, open));
  }
}
