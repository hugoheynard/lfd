import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import type { StockAmount } from "../../channels/stock-valuation.reader.js";
import { pageOf, type Page, type Paged } from "../domain/page.js";
import { StockHoldingsReader } from "../domain/ports/stock-holdings.reader.js";
import { total } from "../domain/services/stock-flow.js";
import {
  locationTotals,
  valueByLocation,
  type ValuedPieces,
} from "../domain/services/value-by-location.js";

/** Un article, sa valeur, et la part de chaque emplacement. */
export interface HeldItemValue extends StockAmount {
  readonly sku: string;
  readonly locations: readonly ValuedPieces[];
}

/** La valeur du stock maintenant ; les totaux portent sur tout, pas sur la page. */
export interface CurrentStockValueView extends Paged<Labelled<HeldItemValue>> {
  readonly total: StockAmount;
  readonly locations: readonly ValuedPieces[];
}

export class GetCurrentStockValueQuery {
  constructor(readonly page: Page) {}
}

/** Ce que vaut le stock maintenant, par SKU et par emplacement (`plan-stock.md`, § 9.3). */
@QueryHandler(GetCurrentStockValueQuery)
export class GetCurrentStockValueHandler implements IQueryHandler<
  GetCurrentStockValueQuery,
  CurrentStockValueView
> {
  constructor(
    private readonly holdings: StockHoldingsReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ page }: GetCurrentStockValueQuery): Promise<CurrentStockValueView> {
    const valued = (await this.holdings.all()).map((holding) => ({
      sku: holding.itemRef,
      pieces: holding.quantity,
      valueMillicents: holding.valueMillicents,
      locations: valueByLocation(holding),
    }));
    const { count, items } = pageOf(valued, page);
    const label = await articleLabeller(this.catalogue, items);
    return {
      total: total(valued),
      locations: locationTotals(valued.flatMap(({ locations }) => locations)),
      count,
      items: items.map(label),
    };
  }
}
