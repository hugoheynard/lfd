import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import {
  StockValuationReader,
  type StockDayRange,
  type StockValuation,
} from "../../channels/stock-valuation.reader.js";
import { CostVariancesReader } from "../domain/ports/cost-variances.reader.js";
import { LedgerSumsReader } from "../domain/ports/ledger-sums.reader.js";
import { stockValuation } from "../domain/services/stock-flow.js";
import { ValuationPeriod } from "../domain/valuation-period.js";

/** La valorisation d'une période, lue au registre et aux écarts de coût. */
@Injectable()
export class LedgerStockValuation extends StockValuationReader {
  constructor(
    private readonly ledger: LedgerSumsReader,
    private readonly variances: CostVariancesReader,
    private readonly clock: Clock,
  ) {
    super();
  }

  async valuationOver(days: StockDayRange): Promise<StockValuation> {
    const period = ValuationPeriod.of(days, instantToLocal(this.clock.now()).day);
    const [sums, variances] = await Promise.all([
      this.ledger.sumsOver(period),
      this.variances.sumsOver(period),
    ]);
    return stockValuation(sums, variances);
  }
}
