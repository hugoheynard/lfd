import { instantToLocal } from "@lfd/contracts";
import type { RevenuePaymentModePeriod, RevenuePaymentModesView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { PaymentModeTalliesReader } from "../../domain/ports/payment-mode-tallies.reader.js";
import { paymentModePeriodOf } from "../../domain/revenue/revenue-payment-modes.js";
import { type DaySpan, revenuePeriodsOf } from "../../domain/revenue/revenue-periods.js";
import { GetRevenuePaymentModesQuery } from "./get-revenue-payment-modes.query.js";

/** Les périodes sont celles du rapport : la carte et la page comparent les mêmes jours. */
@QueryHandler(GetRevenuePaymentModesQuery)
export class GetRevenuePaymentModesHandler implements IQueryHandler<
  GetRevenuePaymentModesQuery,
  RevenuePaymentModesView
> {
  constructor(
    private readonly reader: PaymentModeTalliesReader,
    private readonly clock: Clock,
  ) {}

  async execute({ period, month }: GetRevenuePaymentModesQuery): Promise<RevenuePaymentModesView> {
    const today = instantToLocal(this.clock.now()).day;
    const { current, previous } = revenuePeriodsOf(today, period, month);
    const tallies = await this.reader.talliesOf([current, previous]);
    const periodAt = (span: DaySpan, index: number): RevenuePaymentModePeriod =>
      paymentModePeriodOf(
        span,
        tallies.filter((tally) => tally.spanIndex === index),
      );
    return { period, current: periodAt(current, 0), previous: periodAt(previous, 1) };
  }
}
