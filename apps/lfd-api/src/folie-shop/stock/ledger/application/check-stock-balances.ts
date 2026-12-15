import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  StockBalanceChecks,
  type StockBalanceReport,
} from "../domain/ports/stock-balance-checks.js";

/**
 * Recalcule les soldes à partir du registre et rend les écarts
 * (`plan-stock.md`, § 5.3). Une lecture : un écart réel se corrige par un
 * inventaire, qui laisse sa trace.
 */
export class CheckStockBalancesQuery {}

@QueryHandler(CheckStockBalancesQuery)
export class CheckStockBalancesHandler implements IQueryHandler<
  CheckStockBalancesQuery,
  StockBalanceReport
> {
  constructor(private readonly checks: StockBalanceChecks) {}

  execute(): Promise<StockBalanceReport> {
    return this.checks.discrepancies();
  }
}
