import {
  type DayOrderMixQuery,
  dayOrderMixQuerySchema,
  type DayOrderMixView,
} from "@lfd/contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetDayOrderMixQuery } from "../application/queries/get-day-order-mix.query.js";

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
  orderMix(
    @Query(new ZodQuery(dayOrderMixQuerySchema)) query: DayOrderMixQuery,
  ): Promise<DayOrderMixView> {
    return this.queries.execute<GetDayOrderMixQuery, DayOrderMixView>(
      new GetDayOrderMixQuery(query.date),
    );
  }
}
