import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import { StockValue } from "../../ledger/domain/entities/stock-value.js";
import { StockHoldingsReader } from "../domain/ports/stock-holdings.reader.js";
import { valueByLocation } from "../domain/services/value-by-location.js";
import type { HeldItemValue } from "./get-current-stock-value.js";
import { UnknownArticleError } from "../../shared/domain/unknown-article.error.js";

export interface ItemStockValueView extends HeldItemValue {
  /**
   * Le coût moyen d'une pièce, arrondi au millicentime pour l'écran ; sans
   * pièce, le dernier connu. `null` : l'article n'a jamais eu de coût.
   */
  readonly averageMillicents: bigint | null;
}

export class GetItemStockValueQuery {
  constructor(readonly sku: string) {}
}

/**
 * La valeur d'un article ; un article jamais entré ne vaut rien, ce n'est pas
 * un refus.
 *
 * @throws {UnknownArticleError} ni le stock ni le catalogue ne connaissent ce SKU.
 */
@QueryHandler(GetItemStockValueQuery)
export class GetItemStockValueHandler implements IQueryHandler<
  GetItemStockValueQuery,
  Labelled<ItemStockValueView>
> {
  constructor(
    private readonly holdings: StockHoldingsReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ sku }: GetItemStockValueQuery): Promise<Labelled<ItemStockValueView>> {
    const holding = await this.holdings.one(sku);
    const label = await articleLabeller(this.catalogue, [{ sku }]);
    if (holding === null) {
      const nothing = { pieces: 0, valueMillicents: 0n, averageMillicents: null, locations: [] };
      const view = label({ sku, ...nothing });
      if (view.article === null) {
        throw new UnknownArticleError(sku);
      }
      return view;
    }
    const average = StockValue.rehydrate(holding).averageOf(1);
    return label({
      sku,
      pieces: holding.quantity,
      valueMillicents: holding.valueMillicents,
      averageMillicents: average.unvalued ? null : average.value,
      locations: valueByLocation(holding),
    });
  }
}
