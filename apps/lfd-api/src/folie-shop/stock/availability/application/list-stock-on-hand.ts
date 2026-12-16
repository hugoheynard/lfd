import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import { StockOnHandReader, type StockOnHand } from "../../channels/stock-on-hand.reader.js";

export class ListStockOnHandQuery {
  constructor(readonly skus: readonly string[]) {}
}

/** Physique, réservé et disponible d'un lot de SKU, à chaque emplacement. */
@QueryHandler(ListStockOnHandQuery)
export class ListStockOnHandHandler implements IQueryHandler<
  ListStockOnHandQuery,
  readonly Labelled<StockOnHand>[]
> {
  constructor(
    private readonly onHand: StockOnHandReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ skus }: ListStockOnHandQuery): Promise<readonly Labelled<StockOnHand>[]> {
    const found = [...(await this.onHand.onHandOf(skus)).values()].flat();
    return found.map(await articleLabeller(this.catalogue, found));
  }
}
