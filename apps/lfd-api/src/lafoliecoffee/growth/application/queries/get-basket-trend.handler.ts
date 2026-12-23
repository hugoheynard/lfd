import { instantToLocal } from "@lfd/contracts";
import type { BasketTrendView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { basketTrendOf } from "../../domain/basket/basket-trend.js";
import { BasketReader } from "../../domain/ports/basket.reader.js";
import { barSpansOf } from "../../domain/revenue/revenue-bars.js";
import { GetBasketTrendQuery } from "./get-basket-trend.query.js";

/** Les mêmes semaines et les mêmes mois que le chiffre d'affaires en barres. */
@QueryHandler(GetBasketTrendQuery)
export class GetBasketTrendHandler implements IQueryHandler<GetBasketTrendQuery, BasketTrendView> {
  constructor(
    private readonly reader: BasketReader,
    private readonly clock: Clock,
  ) {}

  async execute({ grain, clientele }: GetBasketTrendQuery): Promise<BasketTrendView> {
    const spans = barSpansOf(instantToLocal(this.clock.now()).day, grain);
    const [figures, lines] = await Promise.all([
      this.reader.figures(spans, clientele),
      this.reader.familyLines(spans, clientele),
    ]);
    return basketTrendOf(grain, spans, figures, lines);
  }
}
