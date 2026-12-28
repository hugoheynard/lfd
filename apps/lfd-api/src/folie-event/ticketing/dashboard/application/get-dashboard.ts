import type {
  FolieEventDashboardView,
  FolieEventSalesView,
  FolieEventWeekSessionView,
} from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import {
  CompanyWalls,
  EventSpaces,
  WeekSessions,
  type WeekSession,
} from "../../../programme/channels/index.js";
import { SoldTickets, TakenSeats } from "../../channels/index.js";
import { SalesReader, type PeriodSales } from "../domain/ports/sales.reader.js";
import { clashingSessions } from "../domain/space-clashes.js";
import { spaceFit } from "../domain/space-fit.js";
import { comparedPeriods, weekOf, type ComparedPeriods } from "../domain/week.js";

export class GetFolieEventDashboardQuery {
  constructor(
    /** Un jour de la semaine voulue ; `null` : aujourd'hui, à Paris. */
    readonly day: string | null,
    readonly staffUserId: string,
  ) {}
}

/**
 * **La première page de Folie Event** (`tableau-de-bord.md`) : les soirées de la
 * semaine et leur remplissage, et ce qui s'est vendu face à la semaine d'avant. Sans
 * société gérée, une semaine vide et des zéros.
 */
@QueryHandler(GetFolieEventDashboardQuery)
export class GetFolieEventDashboardHandler implements IQueryHandler<
  GetFolieEventDashboardQuery,
  FolieEventDashboardView
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly sessions: WeekSessions,
    private readonly seats: TakenSeats,
    private readonly tickets: SoldTickets,
    private readonly spaces: EventSpaces,
    private readonly sales: SalesReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetFolieEventDashboardQuery): Promise<FolieEventDashboardView> {
    const now = this.clock.now();
    const today = instantToLocal(now).day;
    const week = weekOf(query.day ?? today);
    const { legalEntityIds } = await this.walls.of(query.staffUserId);
    const sessions = await this.sessions.between(week.from, week.to, legalEntityIds);
    const shown = await this.shownIn(sessions, legalEntityIds);
    const sales = await this.salesOf(comparedPeriods(week, now), legalEntityIds);
    return {
      weekStartsOn: week.startsOn,
      today,
      sessions: shown,
      filling: fillingOf(shown),
      sales,
    };
  }

  private async shownIn(
    sessions: readonly WeekSession[],
    legalEntityIds: readonly string[],
  ): Promise<readonly FolieEventWeekSessionView[]> {
    if (sessions.length === 0) {
      return [];
    }
    const eventIds = [...new Set(sessions.map(({ eventId }) => eventId))];
    const { bySession } = await this.seats.of(eventIds, legalEntityIds);
    const sold = await this.tickets.bySession(eventIds, legalEntityIds);
    const spaces = await this.spaces.of(eventIds, legalEntityIds);
    const clashing = clashingSessions(
      sessions.map((session) => ({
        ...session,
        cancelled: session.status === "cancelled",
        spaceIds: (spaces.get(session.eventId) ?? []).map(({ id }) => id),
      })),
    );
    return sessions.map(({ startsAt, endsAt, ...session }) => ({
      ...session,
      spaces: (spaces.get(session.eventId) ?? []).map(({ name }) => name),
      clashes: clashing.has(session.sessionId),
      spaceFit: spaceFit(sold.get(session.sessionId) ?? 0, spaces.get(session.eventId)),
      day: instantToLocal(startsAt).day,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      taken: bySession.get(session.sessionId) ?? 0,
    }));
  }

  private async salesOf(
    periods: ComparedPeriods | null,
    legalEntityIds: readonly string[],
  ): Promise<FolieEventDashboardView["sales"]> {
    if (periods === null) {
      return null;
    }
    const { current, previous } = await this.sales.during(periods, legalEntityIds);
    return {
      current: salesView(current),
      previous: salesView(previous),
      sameHour: periods.sameHour,
    };
  }
}

function salesView({ tickets, collectedCents }: PeriodSales): FolieEventSalesView {
  const { paid, offered, free } = tickets;
  return { tickets: { ...tickets, all: paid + offered + free }, collectedCents };
}

/** Un brouillon ne se remplit pas encore, une annulée ne se remplira plus. */
function fillingOf(
  sessions: readonly FolieEventWeekSessionView[],
): FolieEventDashboardView["filling"] {
  const open = sessions.filter(({ status }) => status === "published" || status === "paused");
  return {
    taken: open.reduce((sum, { taken }) => sum + taken, 0),
    capacity: open.reduce((sum, { capacity }) => sum + capacity, 0),
  };
}
