import { instantToLocal } from "@lfd/contracts";
import type { BasketReportView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { basketReportOf, basketSpansOf } from "../../domain/basket/basket-report.js";
import { BasketReader } from "../../domain/ports/basket.reader.js";
import { revenuePeriodsOf } from "../../domain/revenue/revenue-periods.js";
import { GetBasketReportQuery } from "./get-basket-report.query.js";

/** Les périodes du chiffre d'affaires, au jour de Paris : la vue suit la carte qui l'ouvre. */
@QueryHandler(GetBasketReportQuery)
export class GetBasketReportHandler implements IQueryHandler<
  GetBasketReportQuery,
  BasketReportView
> {
  constructor(
    private readonly reader: BasketReader,
    private readonly clock: Clock,
  ) {}

  async execute({ period, month, clientele }: GetBasketReportQuery): Promise<BasketReportView> {
    const periods = revenuePeriodsOf(instantToLocal(this.clock.now()).day, period, month);
    const spans = basketSpansOf(periods);
    const [figures, lines] = await Promise.all([
      this.reader.figures(spans, clientele),
      this.reader.productLines(spans, clientele),
    ]);
    return basketReportOf(period, periods, figures, lines);
  }
}
