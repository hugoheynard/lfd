import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import {
  StockValuationReader,
  type StockDayRange,
  type StockFlow,
  type StockItemFlow,
} from "../../channels/stock-valuation.reader.js";
import { pageOf, type Page, type Paged } from "../domain/page.js";

/** Les totaux portent sur toute la période, pas sur la page. */
export interface StockValuationView extends Paged<Labelled<StockItemFlow>>, StockDayRange {
  readonly totals: StockFlow;
}

export class GetStockValuationQuery {
  constructor(
    readonly days: StockDayRange,
    readonly page: Page,
  ) {}
}

/** Ce qui a fait bouger la valeur du stock sur une période, en tout et par SKU. */
@QueryHandler(GetStockValuationQuery)
export class GetStockValuationHandler implements IQueryHandler<
  GetStockValuationQuery,
  StockValuationView
> {
  constructor(
    private readonly valuations: StockValuationReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ days, page }: GetStockValuationQuery): Promise<StockValuationView> {
    const { totals, items: all } = await this.valuations.valuationOver(days);
    const { count, items } = pageOf(all, page);
    const label = await articleLabeller(this.catalogue, items);
    return { from: days.from, to: days.to, totals, count, items: items.map(label) };
  }
}
