import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import {
  GetKitOrderValueQuery,
  type KitOrderValueView,
} from "../application/get-kit-order-value.js";

/** Les millicentimes en texte, exacts au-delà de 2⁵³. */
export interface KitOrderValueBody extends Omit<KitOrderValueView, "lines" | "valueMillicents"> {
  readonly valueMillicents: string;
  readonly lines: readonly (Omit<KitOrderValueView["lines"][number], "valueMillicents"> & {
    readonly valueMillicents: string;
  })[];
}

/**
 * **Ce que valent des kits assemblés** (`plan-stock.md`, § 7.5).
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock-value/kit-orders`. Le
 * droit est `folie_shop_stock_value`.
 */
@Controller("admin/stock-value/kit-orders")
@AdminSurface("folie_shop_stock_value")
export class AdminKitOrderValuesController {
  constructor(private readonly queries: QueryBus) {}

  @Get(":id")
  @AgentRead("La valeur d'un assemblage de kits de la Folie Shop et de ses composants")
  async one(@Param("id") id: string): Promise<KitOrderValueBody> {
    const view = await this.queries.execute<GetKitOrderValueQuery, KitOrderValueView>(
      new GetKitOrderValueQuery(id),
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
