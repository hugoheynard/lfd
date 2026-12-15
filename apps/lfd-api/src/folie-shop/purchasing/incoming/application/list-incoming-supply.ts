import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { IncomingSupply } from "../../channels/incoming-supply.reader.js";
import { IncomingSupplyBoard } from "../domain/ports/incoming-supply-board.js";

/** Ce qui va arriver, tous entrepôts, l'arrivée la plus proche d'abord. */
export class ListIncomingSupplyQuery {}

@QueryHandler(ListIncomingSupplyQuery)
export class ListIncomingSupplyHandler implements IQueryHandler<
  ListIncomingSupplyQuery,
  readonly IncomingSupply[]
> {
  constructor(private readonly board: IncomingSupplyBoard) {}

  execute(): Promise<readonly IncomingSupply[]> {
    return this.board.all();
  }
}
