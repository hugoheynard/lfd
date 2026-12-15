import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { IncomingStockReader, type IncomingStock } from "../../channels/incoming-stock.reader.js";
import { StockOnHandReader } from "../../channels/stock-on-hand.reader.js";
import { BinStockReader } from "../domain/ports/bin-stock.reader.js";
import { withBins, type StockWithBins } from "./stock-with-bins.js";

export class GetItemStockQuery {
  constructor(readonly sku: string) {}
}

/** La fiche du stock d'un SKU : où sont ses pièces, et ce qui arrive. */
export interface ItemStockView {
  readonly sku: string;
  readonly locations: readonly StockWithBins[];
  readonly incoming: readonly IncomingStock[];
}

/** Un SKU sans stock rend des listes vides : un solde absent vaut zéro (`plan-stock.md`, § 12). */
@QueryHandler(GetItemStockQuery)
export class GetItemStockHandler implements IQueryHandler<GetItemStockQuery, ItemStockView> {
  constructor(
    private readonly onHand: StockOnHandReader,
    private readonly bins: BinStockReader,
    private readonly incoming: IncomingStockReader,
  ) {}

  async execute({ sku }: GetItemStockQuery): Promise<ItemStockView> {
    const [onHand, bins, incoming] = await Promise.all([
      this.onHand.onHandOf([sku]),
      this.bins.placed({ skus: [sku] }),
      this.incoming.incomingOf([sku]),
    ]);
    return {
      sku,
      locations: withBins(onHand.get(sku) ?? [], bins),
      incoming: incoming.get(sku) ?? [],
    };
  }
}
