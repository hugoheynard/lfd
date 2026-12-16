import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import { IncomingStockReader, type IncomingStock } from "../../channels/incoming-stock.reader.js";

export class ListIncomingStockQuery {
  constructor(readonly skus: readonly string[]) {}
}

/** Ce qui arrive pour un lot de SKU : achats et transferts en route. */
@QueryHandler(ListIncomingStockQuery)
export class ListIncomingStockHandler implements IQueryHandler<
  ListIncomingStockQuery,
  readonly Labelled<IncomingStock>[]
> {
  constructor(
    private readonly incoming: IncomingStockReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ skus }: ListIncomingStockQuery): Promise<readonly Labelled<IncomingStock>[]> {
    const found = [...(await this.incoming.incomingOf(skus)).values()].flat();
    return found.map(await articleLabeller(this.catalogue, found));
  }
}
