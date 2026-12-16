import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import {
  GetCustomerReturnValueQuery,
  type CustomerReturnValueView,
} from "../application/get-customer-return-value.js";

/** Les millicentimes en texte, exacts au-delà de 2⁵³. */
export interface CustomerReturnValueBody extends Omit<
  CustomerReturnValueView,
  "lines" | "valueMillicents"
> {
  readonly valueMillicents: string;
  readonly lines: readonly (Omit<CustomerReturnValueView["lines"][number], "valueMillicents"> & {
    readonly valueMillicents: string;
  })[];
}

/**
 * **Ce que valent des pièces rendues** (`plan-stock.md`, § 7.3).
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock-value/customer-returns`.
 * Le droit est `folie_shop_stock_value`.
 */
@Controller("admin/stock-value/customer-returns")
@AdminSurface("folie_shop_stock_value")
export class AdminCustomerReturnValuesController {
  constructor(private readonly queries: QueryBus) {}

  @Get(":id")
  @AgentRead("La valeur avec laquelle un retour client est rentré au stock de la Folie Shop")
  async one(@Param("id") id: string): Promise<CustomerReturnValueBody> {
    const view = await this.queries.execute<GetCustomerReturnValueQuery, CustomerReturnValueView>(
      new GetCustomerReturnValueQuery(id),
    );
    return {
      ...view,
      valueMillicents: String(view.valueMillicents),
      lines: view.lines.map((line) => ({
        ...line,
        valueMillicents: String(line.valueMillicents),
      })),
    };
  }
}
