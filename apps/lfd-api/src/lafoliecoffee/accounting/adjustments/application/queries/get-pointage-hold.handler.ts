import type { PointageHoldView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PointageHoldReader } from "../../domain/ports/pointage-hold.store.js";
import { holdViewOf } from "./closure-board.view.js";
import { GetPointageHoldQuery } from "./get-pointage-hold.query.js";

/** Ligne absente = rien n'est retenu : la lecture le dit (éteint, sans mise en service), elle ne sème rien. */
@QueryHandler(GetPointageHoldQuery)
export class GetPointageHoldHandler implements IQueryHandler<
  GetPointageHoldQuery,
  PointageHoldView
> {
  constructor(private readonly holds: PointageHoldReader) {}

  async execute(): Promise<PointageHoldView> {
    return holdViewOf(await this.holds.read());
  }
}
