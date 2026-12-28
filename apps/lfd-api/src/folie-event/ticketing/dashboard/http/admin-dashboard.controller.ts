import type {
  FolieEventCompanyTotalView,
  FolieEventDashboardView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { dayFilter } from "../../../../platform/shared/http/query-filters.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { GetFolieEventDashboardQuery } from "../application/get-dashboard.js";
import { GetTicketingTotalsQuery } from "../application/get-ticketing-totals.js";

const dashboardFiltersSchema = z.strictObject({ day: dayFilter.optional() });
type DashboardFilters = z.infer<typeof dashboardFiltersSchema>;

/** **La première page**, sous `/folie-event/admin/dashboard` et le droit du bilan. */
@Controller("admin/dashboard")
@AdminSurface("folie_event_programme")
export class AdminDashboardController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead(
    "La semaine de Folie Events : ses soirées et leur remplissage, les billets pris et l'encaissé face à la semaine d'avant",
  )
  dashboard(
    @Query(new ZodQuery(dashboardFiltersSchema)) { day }: DashboardFilters,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventDashboardView> {
    return this.queries.execute<GetFolieEventDashboardQuery, FolieEventDashboardView>(
      new GetFolieEventDashboardQuery(day ?? null, staffUserId),
    );
  }

  @Get("totals")
  @AgentRead(
    "Le total de la billetterie de Folie Events depuis toujours, par société : encaissé, rendu, à rendre et net",
  )
  totals(@StaffUserId() staffUserId: string): Promise<readonly FolieEventCompanyTotalView[]> {
    return this.queries.execute<GetTicketingTotalsQuery, readonly FolieEventCompanyTotalView[]>(
      new GetTicketingTotalsQuery(staffUserId),
    );
  }
}
