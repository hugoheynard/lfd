import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { CheckStockValueQuery } from "../application/check-stock-value.js";
import type { ValueDiscrepancy } from "../domain/ports/stock-value-checks.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/** Un écart de valeur tel que la route le rend : les millicentimes en texte, exacts au-delà de 2⁵³. */
export interface ValueDiscrepancyView {
  readonly itemRef: string;
  readonly expectedQuantity: number;
  readonly recordedQuantity: number;
  readonly expectedValueMillicents: string;
  readonly recordedValueMillicents: string;
}

/**
 * **La vérification de la valeur du stock** (`plan-stock.md`, § 9.2) : par
 * article, la valeur tenue contre la somme du registre, et les écarts trouvés
 * — sans rien corriger.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock-value/checks`. Une
 * valeur : le droit est `folie_shop_stock_value`, distinct de celui qui
 * compte les pièces.
 */
@Controller("admin/stock-value/checks")
@AdminSurface("folie_shop_stock_value")
export class AdminStockValueChecksController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Les écarts entre la valeur du stock de la Folie Shop et son registre")
  async values(): Promise<readonly ValueDiscrepancyView[]> {
    const found = await this.queries.execute<CheckStockValueQuery, readonly ValueDiscrepancy[]>(
      new CheckStockValueQuery(),
    );
    return found.map((discrepancy) => ({
      ...discrepancy,
      expectedValueMillicents: discrepancy.expectedValueMillicents.toString(),
      recordedValueMillicents: discrepancy.recordedValueMillicents.toString(),
    }));
  }
}
