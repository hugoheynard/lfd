import { instantToLocal } from "@lfd/contracts";
import type { RevenuePaymentModesTrendView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { PaymentModeTalliesReader } from "../../domain/ports/payment-mode-tallies.reader.js";
import { barSpansOf } from "../../domain/revenue/revenue-bars.js";
import { paymentModePeriodOf } from "../../domain/revenue/revenue-payment-modes.js";
import { GetRevenuePaymentModesTrendQuery } from "./get-revenue-payment-modes-trend.query.js";

/** Les barres sont celles du CA par semaine ou par mois : mêmes bornes, mêmes commandes. */
@QueryHandler(GetRevenuePaymentModesTrendQuery)
export class GetRevenuePaymentModesTrendHandler implements IQueryHandler<
  GetRevenuePaymentModesTrendQuery,
  RevenuePaymentModesTrendView
> {
  constructor(
    private readonly reader: PaymentModeTalliesReader,
    private readonly clock: Clock,
  ) {}

  async execute({
    grain,
  }: GetRevenuePaymentModesTrendQuery): Promise<RevenuePaymentModesTrendView> {
    const spans = barSpansOf(instantToLocal(this.clock.now()).day, grain);
    const tallies = await this.reader.talliesOf(spans);
    return {
      grain,
      bars: spans.map((span, index) =>
        paymentModePeriodOf(
          span,
          tallies.filter((tally) => tally.spanIndex === index),
        ),
      ),
    };
  }
}
