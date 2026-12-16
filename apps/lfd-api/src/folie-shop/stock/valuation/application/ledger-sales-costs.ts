import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { SalesCostReader, type SalesCost } from "../../channels/sales-cost.reader.js";
import type { StockDayRange } from "../../channels/stock-valuation.reader.js";
import { LedgerSumsReader } from "../domain/ports/ledger-sums.reader.js";
import { salesCosts } from "../domain/services/sales-costs.js";
import { ValuationPeriod } from "../domain/valuation-period.js";

/** Le coût des ventes, lu sur les mouvements qui les ont sorties. */
@Injectable()
export class LedgerSalesCosts extends SalesCostReader {
  constructor(
    private readonly ledger: LedgerSumsReader,
    private readonly clock: Clock,
  ) {
    super();
  }

  async costsOver(days: StockDayRange): Promise<readonly SalesCost[]> {
    const period = ValuationPeriod.of(days, instantToLocal(this.clock.now()).day);
    return salesCosts((await this.ledger.sumsOver(period)).movements);
  }
}
