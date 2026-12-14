import {
  DEFAULT_REVENUE_GRAIN,
  DEFAULT_REVENUE_PERIOD,
  revenueBarsQuerySchema,
  revenueReportQuerySchema,
  type RevenueBarsQuery,
  type RevenueBarsView,
  type RevenueReportQuery,
  type RevenueReportView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetRevenueBarsQuery } from "../application/queries/get-revenue-bars.query.js";
import { GetRevenueReportQuery } from "../application/queries/get-revenue-report.query.js";

/**
 * **Le chiffre d'affaires** — `GET /admin/growth/revenue`
 * (`documentation/commandes/le-chiffre-d-affaires.md`), sous `b2b_growth`, le
 * droit de toutes les vues de l'espace Analytics.
 */
@Controller("admin/growth/revenue")
@AdminSurface("b2b_growth")
export class AdminRevenueReportController {
  constructor(private readonly queries: QueryBus) {}

  /** Le mois en cours par défaut, un mois passé (`month`), ou 30, 90, 365 jours glissants. */
  @Get()
  read(
    @Query(new ZodQuery(revenueReportQuerySchema)) query: RevenueReportQuery,
  ): Promise<RevenueReportView> {
    return this.queries.execute<GetRevenueReportQuery, RevenueReportView>(
      new GetRevenueReportQuery(query.period ?? DEFAULT_REVENUE_PERIOD, query.month),
    );
  }

  /** En barres : 31 jours (par défaut), 8 semaines ou 12 mois. */
  @Get("bars")
  bars(
    @Query(new ZodQuery(revenueBarsQuerySchema)) query: RevenueBarsQuery,
  ): Promise<RevenueBarsView> {
    return this.queries.execute<GetRevenueBarsQuery, RevenueBarsView>(
      new GetRevenueBarsQuery(query.grain ?? DEFAULT_REVENUE_GRAIN),
    );
  }
}
