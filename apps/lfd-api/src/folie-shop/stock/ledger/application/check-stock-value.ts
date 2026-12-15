import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StockValueChecks, type ValueDiscrepancy } from "../domain/ports/stock-value-checks.js";

/**
 * Confronte la valeur de chaque article à la somme du registre
 * (`plan-stock.md`, § 9.2) et rend les écarts, sans rien corriger.
 */
export class CheckStockValueQuery {}

@QueryHandler(CheckStockValueQuery)
export class CheckStockValueHandler implements IQueryHandler<
  CheckStockValueQuery,
  readonly ValueDiscrepancy[]
> {
  constructor(private readonly checks: StockValueChecks) {}

  execute(): Promise<readonly ValueDiscrepancy[]> {
    return this.checks.discrepancies();
  }
}
