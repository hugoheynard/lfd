import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import { IncomingStockReader, type IncomingStock } from "../../channels/incoming-stock.reader.js";
import { StockOnHandReader } from "../../channels/stock-on-hand.reader.js";
import { BinStockReader } from "../domain/ports/bin-stock.reader.js";
import { withBins, type StockWithBins } from "./stock-with-bins.js";
import { UnknownArticleError } from "../../shared/domain/unknown-article.error.js";

export class GetItemStockQuery {
  constructor(readonly sku: string) {}
}

/** La fiche du stock d'un SKU : où sont ses pièces, et ce qui arrive. */
export interface ItemStockView {
  readonly sku: string;
  readonly locations: readonly StockWithBins[];
  readonly incoming: readonly IncomingStock[];
}

/**
 * Un article sans stock rend des listes vides : un solde absent vaut zéro
 * (`plan-stock.md`, § 12).
 *
 * @throws {UnknownArticleError} ni le stock ni le catalogue ne connaissent ce SKU.
 */
@QueryHandler(GetItemStockQuery)
export class GetItemStockHandler implements IQueryHandler<
  GetItemStockQuery,
  Labelled<ItemStockView>
> {
  constructor(
    private readonly onHand: StockOnHandReader,
    private readonly bins: BinStockReader,
    private readonly incoming: IncomingStockReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ sku }: GetItemStockQuery): Promise<Labelled<ItemStockView>> {
    const [onHand, bins, incoming, label] = await Promise.all([
      this.onHand.onHandOf([sku]),
      this.bins.placed({ skus: [sku] }),
      this.incoming.incomingOf([sku]),
      articleLabeller(this.catalogue, [{ sku }]),
    ]);
    const view = label({
      sku,
      locations: withBins(onHand.get(sku) ?? [], bins),
      incoming: incoming.get(sku) ?? [],
    });
    if (view.article === null && view.locations.length === 0 && view.incoming.length === 0) {
      throw new UnknownArticleError(sku);
    }
    return view;
  }
}
