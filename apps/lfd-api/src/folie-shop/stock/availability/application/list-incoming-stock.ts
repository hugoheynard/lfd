import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { IncomingStockReader, type IncomingStock } from "../../channels/incoming-stock.reader.js";

export class ListIncomingStockQuery {
  constructor(readonly skus: readonly string[]) {}
}

/** Ce qui arrive pour un lot de SKU : achats et transferts en route. */
@QueryHandler(ListIncomingStockQuery)
export class ListIncomingStockHandler implements IQueryHandler<
  ListIncomingStockQuery,
  readonly IncomingStock[]
> {
  constructor(private readonly incoming: IncomingStockReader) {}

  async execute({ skus }: ListIncomingStockQuery): Promise<readonly IncomingStock[]> {
    return [...(await this.incoming.incomingOf(skus)).values()].flat();
  }
}
