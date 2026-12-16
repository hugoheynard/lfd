import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { CheckStockBalancesQuery } from "../application/check-stock-balances.js";
import type { StockBalanceReport } from "../domain/ports/stock-balance-checks.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **La vérification des soldes du stock** (`plan-stock.md`, § 5.3) : les
 * soldes recalculés à partir du registre, et les écarts trouvés — sans rien
 * corriger. Un écart réel se corrige par un inventaire.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/checks/balances`. Des
 * quantités seulement : le droit est `folie_shop_stock`.
 */
@Controller("admin/stock/checks")
@AdminSurface("folie_shop_stock")
export class AdminStockChecksController {
  constructor(private readonly queries: QueryBus) {}

  @Get("balances")
  @AgentRead("Les écarts entre les quantités en stock de la Folie Shop et leur registre")
  balances(): Promise<StockBalanceReport> {
    return this.queries.execute<CheckStockBalancesQuery, StockBalanceReport>(
      new CheckStockBalancesQuery(),
    );
  }
}
