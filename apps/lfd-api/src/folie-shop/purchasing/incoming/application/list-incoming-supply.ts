import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import type { IncomingSupply } from "../../channels/incoming-supply.reader.js";
import { IncomingSupplyBoard } from "../domain/ports/incoming-supply-board.js";

/** Ce qui va arriver, tous entrepôts, l'arrivée la plus proche d'abord. */
export class ListIncomingSupplyQuery {}

@QueryHandler(ListIncomingSupplyQuery)
export class ListIncomingSupplyHandler implements IQueryHandler<
  ListIncomingSupplyQuery,
  readonly Labelled<IncomingSupply>[]
> {
  constructor(
    private readonly board: IncomingSupplyBoard,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute(): Promise<readonly Labelled<IncomingSupply>[]> {
    const incoming = await this.board.all();
    return incoming.map(await articleLabeller(this.catalogue, incoming));
  }
}
