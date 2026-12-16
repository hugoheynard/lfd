import {
  DEFAULT_REVENUE_PERIOD,
  orderAdoptionQuerySchema,
  type OrderAdoptionQuery,
  type OrderAdoptionView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetOrderAdoptionQuery } from "../application/queries/get-order-adoption.query.js";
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
}
