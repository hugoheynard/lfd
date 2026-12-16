import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import {
  SalesCostReader,
  type SalesCost,
  type SoldCost,
} from "../../channels/sales-cost.reader.js";
import type { StockDayRange } from "../../channels/stock-valuation.reader.js";
import { pageOf, type Page, type Paged } from "../domain/page.js";
import { soldTotal } from "../domain/services/sales-costs.js";

/** Les totaux portent sur toute la période, pas sur la page. */
export interface SalesCostsView extends Paged<Labelled<SalesCost>>, StockDayRange {
  readonly online: SoldCost;
  readonly shops: SoldCost;
  readonly total: SoldCost;
}

export class ListSalesCostsQuery {
  constructor(
    readonly days: StockDayRange,
    readonly page: Page,
  ) {}
}

/** Ce que les pièces vendues avaient coûté ; la marge demande le prix de vente, que le stock n'a pas. */
@QueryHandler(ListSalesCostsQuery)
export class ListSalesCostsHandler implements IQueryHandler<ListSalesCostsQuery, SalesCostsView> {
  constructor(
    private readonly costs: SalesCostReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ days, page }: ListSalesCostsQuery): Promise<SalesCostsView> {
    const all = await this.costs.costsOver(days);
    const { count, items } = pageOf(all, page);
    const label = await articleLabeller(this.catalogue, items);
    return {
      from: days.from,
      to: days.to,
      online: soldTotal(all.map(({ online }) => online)),
      shops: soldTotal(all.map(({ shops }) => shops)),
      total: soldTotal(all.map((cost) => cost.total)),
      count,
      items: items.map(label),
    };
  }
}
