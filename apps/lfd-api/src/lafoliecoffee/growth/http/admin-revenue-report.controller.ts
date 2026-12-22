import {
  DEFAULT_REVENUE_GRAIN,
  DEFAULT_REVENUE_PAYMENT_MODE_GRAIN,
  DEFAULT_REVENUE_PERIOD,
  revenueBarsQuerySchema,
  revenuePaymentModesTrendQuerySchema,
  revenueReportQuerySchema,
  type RevenueBarsQuery,
  type RevenueBarsView,
  type RevenuePaymentModesTrendQuery,
  type RevenuePaymentModesTrendView,
  type RevenuePaymentModesView,
  type RevenueReportQuery,
  type RevenueReportView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetRevenueBarsQuery } from "../application/queries/get-revenue-bars.query.js";
import { GetRevenuePaymentModesQuery } from "../application/queries/get-revenue-payment-modes.query.js";
import { GetRevenuePaymentModesTrendQuery } from "../application/queries/get-revenue-payment-modes-trend.query.js";
import { GetRevenueReportQuery } from "../application/queries/get-revenue-report.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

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
  @AgentRead("Le chiffre d'affaires d'un mois ou d'une période glissante")
  read(
    @Query(new ZodQuery(revenueReportQuerySchema)) query: RevenueReportQuery,
  ): Promise<RevenueReportView> {
    return this.queries.execute<GetRevenueReportQuery, RevenueReportView>(
      new GetRevenueReportQuery(query.period ?? DEFAULT_REVENUE_PERIOD, query.month),
    );
  }

  /** En barres : 31 jours (par défaut), 8 semaines ou 12 mois. */
  @Get("bars")
  @AgentRead("Le chiffre d'affaires en barres, par jour, semaine ou mois")
  bars(
    @Query(new ZodQuery(revenueBarsQuerySchema)) query: RevenueBarsQuery,
  ): Promise<RevenueBarsView> {
    return this.queries.execute<GetRevenueBarsQuery, RevenueBarsView>(
      new GetRevenueBarsQuery(query.grain ?? DEFAULT_REVENUE_GRAIN),
    );
  }

  /** Les comptes pros et leur CA par mode de paiement, sur la période du rapport. */
  @Get("payment-modes")
  @AgentRead("Les comptes pros et leur chiffre d'affaires par mode de paiement")
  paymentModes(
    @Query(new ZodQuery(revenueReportQuerySchema)) query: RevenueReportQuery,
  ): Promise<RevenuePaymentModesView> {
    return this.queries.execute<GetRevenuePaymentModesQuery, RevenuePaymentModesView>(
      new GetRevenuePaymentModesQuery(query.period ?? DEFAULT_REVENUE_PERIOD, query.month),
    );
  }

  /** Leur évolution : 12 mois (par défaut) ou 8 semaines. */
  @Get("payment-modes/trend")
  @AgentRead("L'évolution des modes de paiement des comptes pros, par semaine ou mois")
  paymentModesTrend(
    @Query(new ZodQuery(revenuePaymentModesTrendQuerySchema)) query: RevenuePaymentModesTrendQuery,
  ): Promise<RevenuePaymentModesTrendView> {
    return this.queries.execute<GetRevenuePaymentModesTrendQuery, RevenuePaymentModesTrendView>(
      new GetRevenuePaymentModesTrendQuery(query.grain ?? DEFAULT_REVENUE_PAYMENT_MODE_GRAIN),
    );
  }
}
