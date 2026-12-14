import type { AdjustmentFourEyesView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { AdjustmentFourEyesReader } from "../../domain/ports/adjustment-four-eyes.store.js";
import { fourEyesIsOn } from "../../domain/services/review-safeguards.js";
import { GetAdjustmentFourEyesQuery } from "./get-adjustment-four-eyes.query.js";

/** Ligne absente = allumée : la lecture le dit, elle ne sème rien. */
@QueryHandler(GetAdjustmentFourEyesQuery)
export class GetAdjustmentFourEyesHandler implements IQueryHandler<
  GetAdjustmentFourEyesQuery,
  AdjustmentFourEyesView
> {
  constructor(private readonly setting: AdjustmentFourEyesReader) {}

  async execute(): Promise<AdjustmentFourEyesView> {
    return { enabled: fourEyesIsOn(await this.setting.read()) };
  }
}
