import {
  type ResuppliesToProduceView,
  type ResupplyProductionDayView,
  resupplyServiceDaySchema,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetResupplyProductionDayQuery } from "../application/get-resupply-production-day.query.js";
import { ListResuppliesToProduceQuery } from "../application/list-resupplies-to-produce.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Réassorts à produire** — l'écran du fournil, EN LECTURE (R1, §12).
 *
 * Servi par le commerce, qui possède le réassort, et lu par l'écran du
 * fournil côté navigateur : aucun bloc serveur ne traverse
 * (`production → b2b` reste interdit). Le canal du fournil viendra en R3,
 * quand le réassort entrera au plan figé. Sous le droit des réassorts
 * (`production_resupply:read`), à part depuis le 2026-10-28 (Hugo) : ni la
 * fiche d'atelier ni le prévisionnel ne l'ouvrent plus.
 */
@Controller("admin/site-resupplies/to-produce")
@AdminSurface("production_resupply")
export class AdminResuppliesToProduceController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Les réassorts de boutique à produire par le fournil, toutes journées ouvertes")
  @RequirePermission("production_resupply:read")
  list(): Promise<ResuppliesToProduceView> {
    return this.queries.execute<ListResuppliesToProduceQuery, ResuppliesToProduceView>(
      new ListResuppliesToProduceQuery(),
    );
  }

  /**
   * Une journée, réassorts figés compris : l'onglet « Réassorts » de Prod
   * manager (R3d, 2026-10-21). Sous le même droit.
   */
  @Get(":day")
  @AgentRead("Les réassorts de boutique d'une journée de production, figés compris")
  @RequirePermission("production_resupply:read")
  day(
    @Param("day", new ZodQuery(resupplyServiceDaySchema)) day: string,
  ): Promise<ResupplyProductionDayView> {
    return this.queries.execute<GetResupplyProductionDayQuery, ResupplyProductionDayView>(
      new GetResupplyProductionDayQuery(day),
    );
  }
}
