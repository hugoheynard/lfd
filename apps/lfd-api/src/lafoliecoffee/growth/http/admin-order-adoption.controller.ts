import {
  DEFAULT_REVENUE_GRAIN,
  DEFAULT_REVENUE_PERIOD,
  orderAdoptionQuerySchema,
  orderAdoptionTrendQuerySchema,
  type OrderAdoptionQuery,
  type OrderAdoptionTrendQuery,
  type OrderAdoptionTrendView,
  type OrderAdoptionView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetOrderAdoptionQuery } from "../application/queries/get-order-adoption.query.js";
import { GetOrderAdoptionTrendQuery } from "../application/queries/get-order-adoption-trend.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **L'adoption de la marketplace** — `GET /admin/growth/order-adoption`
 * (`documentation/commandes/adoption-marketplace.md`), sous `b2b_growth`, le
 * droit de toutes les vues de l'espace Analytics.
 */
@Controller("admin/growth/order-adoption")
@AdminSurface("b2b_growth")
export class AdminOrderAdoptionController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Qui passe les commandes, le client ou l'équipe, comparé à la période d'avant")
  read(
    @Query(new ZodQuery(orderAdoptionQuerySchema)) query: OrderAdoptionQuery,
  ): Promise<OrderAdoptionView> {
    return this.queries.execute<GetOrderAdoptionQuery, OrderAdoptionView>(
      new GetOrderAdoptionQuery(query.period ?? DEFAULT_REVENUE_PERIOD),
    );
  }

  /** Dans le temps : 31 jours (par défaut), 8 semaines ou 12 mois, et les comptes concernés. */
  @Get("trend")
  @AgentRead("L'évolution de la part des commandes prises par l'équipe, et les comptes concernés")
  trend(
    @Query(new ZodQuery(orderAdoptionTrendQuerySchema)) query: OrderAdoptionTrendQuery,
  ): Promise<OrderAdoptionTrendView> {
    return this.queries.execute<GetOrderAdoptionTrendQuery, OrderAdoptionTrendView>(
      new GetOrderAdoptionTrendQuery(query.grain ?? DEFAULT_REVENUE_GRAIN),
    );
  }
}
