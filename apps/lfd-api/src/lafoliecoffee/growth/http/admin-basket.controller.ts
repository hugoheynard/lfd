import {
  basketReportQuerySchema,
  basketTrendQuerySchema,
  DEFAULT_BASKET_GRAIN,
  DEFAULT_REVENUE_PERIOD,
  type BasketReportQuery,
  type BasketReportView,
  type BasketTrendQuery,
  type BasketTrendView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetBasketReportQuery } from "../application/queries/get-basket-report.query.js";
import { GetBasketTrendQuery } from "../application/queries/get-basket-trend.query.js";

/**
 * **Le panier moyen** — `GET /admin/growth/revenue/basket`
 * (`documentation/commandes/le-panier-moyen.md`), sous `b2b_growth`, le droit de
 * toutes les vues de l'espace Analytics.
 */
@Controller("admin/growth/revenue/basket")
@AdminSurface("b2b_growth")
export class AdminBasketController {
  constructor(private readonly queries: QueryBus) {}

  /** Les périodes de la page Chiffre d'affaires. */
  @Get()
  @AgentRead("Le panier moyen d'une période : familles, articles et tailles de panier")
  read(
    @Query(new ZodQuery(basketReportQuerySchema)) query: BasketReportQuery,
  ): Promise<BasketReportView> {
    return this.queries.execute<GetBasketReportQuery, BasketReportView>(
      new GetBasketReportQuery(
        query.period ?? DEFAULT_REVENUE_PERIOD,
        query.month,
        query.clientele ?? null,
      ),
    );
  }

  /** 8 semaines (par défaut) ou 12 mois. */
  @Get("trend")
  @AgentRead("L'évolution du panier moyen et de ses familles, par semaine ou mois")
  trend(
    @Query(new ZodQuery(basketTrendQuerySchema)) query: BasketTrendQuery,
  ): Promise<BasketTrendView> {
    return this.queries.execute<GetBasketTrendQuery, BasketTrendView>(
      new GetBasketTrendQuery(query.grain ?? DEFAULT_BASKET_GRAIN, query.clientele ?? null),
    );
  }
}
