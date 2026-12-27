import type { OrderRemindersView } from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { dayFilter } from "../../../platform/shared/http/query-filters.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetOrderRemindersQuery } from "../application/queries/get-order-reminders.query.js";

const orderRemindersQuerySchema = z.strictObject({ date: dayFilter });
type OrderRemindersParams = z.infer<typeof orderRemindersQuerySchema>;

/**
 * **Les relances** : qui appeler pour une journée, et ce que l'appel a donné.
 * Même ressource que les fiches, et que « Noter un contact » qui l'alimente.
 */
@Controller("admin/order-reminders")
@AdminSurface("b2b_companies")
export class AdminOrderRemindersController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead(
    "Tous les clients et sous-comptes à relancer : jamais commandé, rien pour un jour donné, contacté, et commande passée après le contact",
  )
  read(
    @Query(new ZodQuery(orderRemindersQuerySchema)) query: OrderRemindersParams,
  ): Promise<OrderRemindersView> {
    return this.queries.execute<GetOrderRemindersQuery, OrderRemindersView>(
      new GetOrderRemindersQuery(query.date),
    );
  }
}
