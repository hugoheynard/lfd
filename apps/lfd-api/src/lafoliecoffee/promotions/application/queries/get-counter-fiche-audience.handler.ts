import type { CounterFichePromotionAudienceView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CounterFichePromotionAudience } from "../../domain/ports/counter-fiche-promotion-audience.js";
import { GetCounterFicheAudienceQuery } from "./get-counter-fiche-audience.query.js";

/** Ligne absente = le défaut : la lecture le dit, elle ne sème rien. */
@QueryHandler(GetCounterFicheAudienceQuery)
export class GetCounterFicheAudienceHandler implements IQueryHandler<
  GetCounterFicheAudienceQuery,
  CounterFichePromotionAudienceView
> {
  constructor(private readonly setting: CounterFichePromotionAudience) {}

  async execute(): Promise<CounterFichePromotionAudienceView> {
    return { audience: await this.setting.current() };
  }
}
