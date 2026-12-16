import { Body, Controller, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../../platform/shared/http/zod-body.pipe.js";
import { SetPurchaseCoverageCommand } from "../../forecast/application/set-purchase-coverage.js";
import { WithdrawPurchaseCoverageCommand } from "../../forecast/application/withdraw-purchase-coverage.js";
import {
  GetPlanningSettingsQuery,
  type CategoryPlanningSettings,
} from "../application/get-planning-settings.js";
import { SetSizeCurveCommand } from "../application/set-size-curve.js";
import { WithdrawSizeCurveCommand } from "../application/withdraw-size-curve.js";
import {
  coverageSchema,
  sizeCurveSchema,
  type CoverageBody,
  type SizeCurveBody,
} from "./planning-settings-payloads.js";

/**
 * **Les réglages des prévisions** (`plan-stock.md`, § 10.3, § 10.3 bis), par
 * catégorie : la couverture voulue et la courbe de tailles saisie. Les délais
 * sont ceux du fournisseur, sur sa fiche.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/purchasing/planning-settings`.
 */
@Controller("admin/purchasing/planning-settings")
@AdminSurface("folie_shop_purchasing")
export class AdminPlanningSettingsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead(
    "Les réglages d'achat par catégorie de la Folie Shop : semaines de stock voulues et répartition des tailles",
  )
  all(): Promise<readonly CategoryPlanningSettings[]> {
    return this.queries.execute<GetPlanningSettingsQuery, readonly CategoryPlanningSettings[]>(
      new GetPlanningSettingsQuery(),
    );
  }

  @Put("categories/:categoryId/coverage")
  @HttpCode(204)
  @Idempotent("pose un état : la même couverture renvoyée ne s'écrit pas")
  async setCoverage(
    @Param("categoryId") categoryId: string,
    @Body(new ZodBody(coverageSchema)) body: CoverageBody,
  ): Promise<void> {
    await this.commands.execute<SetPurchaseCoverageCommand, void>(
      new SetPurchaseCoverageCommand(categoryId, body.weeks),
    );
  }

  @Post("categories/:categoryId/coverage/withdraw")
  @HttpCode(204)
  @Idempotent("pose un état : une couverture déjà retirée ne se retire pas deux fois")
  async withdrawCoverage(@Param("categoryId") categoryId: string): Promise<void> {
    await this.commands.execute<WithdrawPurchaseCoverageCommand, void>(
      new WithdrawPurchaseCoverageCommand(categoryId),
    );
  }

  @Put("categories/:categoryId/size-curve")
  @HttpCode(204)
  @Idempotent("pose un état : la même courbe renvoyée ne s'écrit pas")
  async setSizeCurve(
    @Param("categoryId") categoryId: string,
    @Body(new ZodBody(sizeCurveSchema)) body: SizeCurveBody,
  ): Promise<void> {
    await this.commands.execute<SetSizeCurveCommand, void>(
      new SetSizeCurveCommand(categoryId, body.weights),
    );
  }

  @Post("categories/:categoryId/size-curve/withdraw")
  @HttpCode(204)
  @Idempotent("pose un état : une courbe déjà retirée ne se retire pas deux fois")
  async withdrawSizeCurve(@Param("categoryId") categoryId: string): Promise<void> {
    await this.commands.execute<WithdrawSizeCurveCommand, void>(
      new WithdrawSizeCurveCommand(categoryId),
    );
  }
}
