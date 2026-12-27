import {
  orderRhythmQuerySchema,
  type OrderRhythmQuery,
  type OrderRhythmView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetOrderRhythmQuery } from "../application/queries/get-order-rhythm.query.js";

/** **Les heures de commande et la régularité**, sous le droit de l'espace Analytics. */
@Controller("admin/growth/order-rhythm")
@AdminSurface("b2b_growth")
export class AdminOrderRhythmController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead(
    "À quels jours et heures les clients pros commandent, par activité NAF, et le score de régularité de chacun",
  )
  read(
    @Query(new ZodQuery(orderRhythmQuerySchema)) query: OrderRhythmQuery,
  ): Promise<OrderRhythmView> {
    return this.queries.execute<GetOrderRhythmQuery, OrderRhythmView>(
      new GetOrderRhythmQuery(query),
    );
  }
}
