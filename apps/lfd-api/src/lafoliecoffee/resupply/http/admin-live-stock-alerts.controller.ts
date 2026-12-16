import type { LiveStockAlertsView } from "@lfd/backoffice-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { ListLiveStockAlertsQuery } from "../application/list-live-stock-alerts.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les alertes de stock vivantes de tous les points** — l'en-tête de
 * « Réassorts à produire » (R1b). Sous le même droit que
 * `admin/site-resupplies/to-produce` : les réassorts (`production_resupply:read`).
 */
@Controller("admin/site-stock-alerts/live")
@AdminSurface("production_resupply")
export class AdminLiveStockAlertsController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Les alertes de rupture et de stock faible de tous les points de vente")
  @RequirePermission("production_resupply:read")
  list(): Promise<LiveStockAlertsView> {
    return this.queries.execute<ListLiveStockAlertsQuery, LiveStockAlertsView>(
      new ListLiveStockAlertsQuery(),
    );
  }
}
