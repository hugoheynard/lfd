import { Body, Controller, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../../platform/shared/http/zod-body.pipe.js";
import { AcceptOrderBudgetCommand } from "../application/accept-order-budget.js";
import { GetOrderBudgetQuery, type OrderBudgetView } from "../application/get-order-budget.js";
import { GetSeasonBudgetQuery, type SeasonBudgetView } from "../application/get-season-budget.js";
import { SetSeasonBudgetCommand } from "../application/set-season-budget.js";
import { SetSeasonPlanRateCommand } from "../application/set-season-plan-rate.js";
import {
  acceptOrderBudgetSchema,
  planRateSchema,
  seasonBudgetSchema,
  type AcceptOrderBudgetBody,
  type PlanRateBody,
  type SeasonBudgetBody,
} from "./budget-payloads.js";

/**
 * **Le budget d'achat des saisons** (`plan-stock.md`, § 10.3 bis) : budget,
 * engagé, reçu, reste, les taux de plan, et ce qu'une commande y fait.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/purchasing/season-budgets`. Que
 * des montants : le droit est `folie_shop_stock_value`.
 */
@Controller("admin/purchasing/season-budgets")
@AdminSurface("folie_shop_stock_value")
export class AdminSeasonBudgetsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Ce que cette commande fait, ou a fait, au budget de sa saison. */
  @Get("orders/:orderId")
  @AgentRead(
    "Le poids d'une commande fournisseur de la Folie Shop sur le budget de sa saison, et l'accord donné",
  )
  order(@Param("orderId") orderId: string): Promise<OrderBudgetView> {
    return this.queries.execute<GetOrderBudgetQuery, OrderBudgetView>(
      new GetOrderBudgetQuery(orderId),
    );
  }

  /**
   * Accepte ce que ce brouillon dépasse, ou qu'on ne puisse pas le dire. 409 si
   * c'est pire que ce que l'écran montrait : il se relit.
   */
  @Post("orders/:orderId/accept")
  @HttpCode(204)
  async accept(
    @Param("orderId") orderId: string,
    @Body(new ZodBody(acceptOrderBudgetSchema)) body: AcceptOrderBudgetBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<AcceptOrderBudgetCommand, void>(
      new AcceptOrderBudgetCommand(orderId, body.seen, staffUserId, intentKey),
    );
  }

  @Get(":seasonId")
  @AgentRead("Le budget d'achat d'une saison de la Folie Shop, par catégorie : engagé, reçu, reste")
  one(@Param("seasonId") seasonId: string): Promise<SeasonBudgetView> {
    return this.queries.execute<GetSeasonBudgetQuery, SeasonBudgetView>(
      new GetSeasonBudgetQuery(seasonId),
    );
  }

  @Put(":seasonId/categories/:categoryId")
  @HttpCode(204)
  @Idempotent("pose un état : le même budget renvoyé ne s'écrit pas")
  async setBudget(
    @Param("seasonId") seasonId: string,
    @Param("categoryId") categoryId: string,
    @Body(new ZodBody(seasonBudgetSchema)) body: SeasonBudgetBody,
  ): Promise<void> {
    await this.commands.execute<SetSeasonBudgetCommand, void>(
      new SetSeasonBudgetCommand(seasonId, categoryId, body.budgetCents),
    );
  }

  @Put(":seasonId/rates/:currencyCode")
  @HttpCode(204)
  @Idempotent("pose un état : le même taux renvoyé ne s'écrit pas")
  async setRate(
    @Param("seasonId") seasonId: string,
    @Param("currencyCode") currencyCode: string,
    @Body(new ZodBody(planRateSchema)) body: PlanRateBody,
  ): Promise<void> {
    await this.commands.execute<SetSeasonPlanRateCommand, void>(
      new SetSeasonPlanRateCommand(seasonId, currencyCode, body.perEuro),
    );
  }
}
