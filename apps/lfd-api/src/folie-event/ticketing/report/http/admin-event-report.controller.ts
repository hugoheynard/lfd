import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import type { FolieEventReportView } from "../application/event-report.views.js";
import { GetEventReportQuery } from "../application/get-event-report.js";

/**
 * **Le bilan d'un événement** (`plan-e5.md`, § 6.5 et § 7), sous
 * `/folie-event/admin/events` et le droit du programme (`folie_event_programme`,
 * § 12.1) : un événement d'une autre société répond 404.
 */
@Controller("admin/events")
@AdminSurface("folie_event_programme")
export class AdminEventReportController {
  constructor(private readonly queries: QueryBus) {}

  @Get(":id/report")
  @AgentRead(
    "Le bilan d'un événement de Folie Events : billets vendus, offerts, gratuits, réémis et revendus, présents à la porte, recette par taux de TVA, remboursé et reste à rendre",
  )
  report(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventReportView> {
    return this.queries.execute<GetEventReportQuery, FolieEventReportView>(
      new GetEventReportQuery(id, staffUserId),
    );
  }
}
