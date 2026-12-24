import type { FolieEventSalesCurveView } from "@lfd/backoffice-contracts";
import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { GetSalesCurveQuery } from "../application/get-sales-curve.js";

/**
 * **La courbe des ventes**, sous `/folie-event/admin/events` et le droit du
 * programme, comme le bilan : des nombres, personne n'y figure. Un événement
 * d'une autre société répond 404.
 */
@Controller("admin/events")
@AdminSurface("folie_event_programme")
export class AdminSalesCurveController {
  constructor(private readonly queries: QueryBus) {}

  @Get(":id/sales-curve")
  @AgentRead(
    "Les places prises d'un événement de Folie Events par jour et par tarif, payées et gratuites, sans les offertes",
  )
  curve(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventSalesCurveView> {
    return this.queries.execute<GetSalesCurveQuery, FolieEventSalesCurveView>(
      new GetSalesCurveQuery(id, staffUserId),
    );
  }
}
