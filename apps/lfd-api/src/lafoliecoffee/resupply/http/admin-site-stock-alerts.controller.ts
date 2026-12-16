import {
  type DeclareStockAlertPayload,
  declareStockAlertSchema,
  type SiteStockAlertsView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { DeclareStockAlertCommand } from "../application/declare-stock-alert.command.js";
import { LiftStockAlertCommand } from "../application/lift-stock-alert.command.js";
import { ListSiteStockAlertsQuery } from "../application/list-site-stock-alerts.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Rupture et stock faible** — Comptoir › Réassort, pour le point du
 * bandeau (R1b, `reassort-boutiques/README.md`,
 * 2026-10-21). Sous `handover_counter`, comme la commande et la réception du
 * réassort. Le point est dans l'URL et dans chaque `where`.
 */
@Controller("admin/site-stock-alerts/sites")
@AdminSurface("handover_counter")
export class AdminSiteStockAlertsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(":siteId")
  @AgentRead("Les alertes de rupture et de stock faible d'un point de vente")
  @RequirePermission("handover_counter:read")
  list(@Param("siteId") siteId: string): Promise<SiteStockAlertsView> {
    return this.queries.execute<ListSiteStockAlertsQuery, SiteStockAlertsView>(
      new ListSiteStockAlertsQuery(siteId),
    );
  }

  @Post(":siteId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission("handover_counter:write")
  @Idempotent(
    "pose le niveau : rejouée, elle retrouve l'alerte vivante de l'article (une seule par site et article) et y repose le même niveau ; aucune seconde alerte, aucun fait",
  )
  async declare(
    @Param("siteId") siteId: string,
    @Body(new ZodBody(declareStockAlertSchema)) body: DeclareStockAlertPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<DeclareStockAlertCommand, void>(
      new DeclareStockAlertCommand(siteId, body.sku, body.level, staffUserId),
    );
  }

  @Post(":siteId/:alertId/lift")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission("handover_counter:write")
  @Idempotent(
    "transition : rejouée sur une alerte levée, l'agrégat refuse (409 StockAlertAlreadyLiftedError) avant toute écriture",
  )
  async lift(
    @Param("siteId") siteId: string,
    @Param("alertId") alertId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<LiftStockAlertCommand, void>(
      new LiftStockAlertCommand(siteId, alertId, staffUserId),
    );
  }
}
