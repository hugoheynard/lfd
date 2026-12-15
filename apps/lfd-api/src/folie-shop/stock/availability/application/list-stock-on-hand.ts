import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StockOnHandReader, type StockOnHand } from "../../channels/stock-on-hand.reader.js";

export class ListStockOnHandQuery {
  constructor(readonly skus: readonly string[]) {}
}

/** Physique, réservé et disponible d'un lot de SKU, à chaque emplacement. */
@QueryHandler(ListStockOnHandQuery)
export class ListStockOnHandHandler implements IQueryHandler<
  ListStockOnHandQuery,
  readonly StockOnHand[]
> {
  constructor(private readonly onHand: StockOnHandReader) {}

  async execute({ skus }: ListStockOnHandQuery): Promise<readonly StockOnHand[]> {
    return [...(await this.onHand.onHandOf(skus)).values()].flat();
  }
}
