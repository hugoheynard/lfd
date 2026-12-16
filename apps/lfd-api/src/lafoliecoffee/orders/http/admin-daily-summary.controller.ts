import {
  type DayOrderMixQuery,
  dayOrderMixQuerySchema,
  type DayOrderMixView,
  type RegularAbsenteesQuery,
  regularAbsenteesQuerySchema,
  type RegularAbsenteesView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetRegularAbsenteesQuery } from "../application/queries/get-regular-absentees.query.js";
import { GetDayOrderMixQuery } from "../application/queries/get-day-order-mix.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **La Synthèse du jour** du commercial, et plus tard le mail qui la reprend.
 * Elle lit les commandes sans les ouvrir : ressource `b2b_orders`.
 */
@Controller("admin/daily-summary")
@AdminSurface("b2b_orders")
export class AdminDailySummaryController {
  constructor(private readonly queries: QueryBus) {}

  /** Les commandes d'une date de SERVICE, par point / livraison et clientèle. */
  @Get("order-mix")
  @AgentRead("Les commandes d'un jour de service, réparties par point, livraison et clientèle")
  orderMix(
    @Query(new ZodQuery(dayOrderMixQuerySchema)) query: DayOrderMixQuery,
  ): Promise<DayOrderMixView> {
    return this.queries.execute<GetDayOrderMixQuery, DayOrderMixView>(
      new GetDayOrderMixQuery(query.date),
    );
  }

  /** Les comptes réguliers sans commande pour une date de SERVICE ; le seuil vient de l'écran. */
  @Get("regular-absentees")
  @AgentRead("Les clients réguliers qui n'ont pas commandé pour un jour donné")
  regularAbsentees(
    @Query(new ZodQuery(regularAbsenteesQuerySchema)) query: RegularAbsenteesQuery,
  ): Promise<RegularAbsenteesView> {
    return this.queries.execute<GetRegularAbsenteesQuery, RegularAbsenteesView>(
      new GetRegularAbsenteesQuery(query.date, query.minDaysPerWeek, query.weeks),
    );
  }
}
