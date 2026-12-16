import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { CustomerReturnView } from "../application/customer-return-view.js";
import { GetCustomerReturnQuery } from "../application/get-customer-return.js";
import { ListCustomerReturnsQuery } from "../application/list-customer-returns.js";
import { RecordCustomerReturnCommand } from "../application/record-customer-return.js";
import {
  customerReturnSchema,
  customerReturnsQuerySchema,
  type CustomerReturnBody,
  type CustomerReturnsQuery,
} from "./customer-return-payloads.js";

/**
 * **Les retours clients** (`plan-stock.md`, § 7.3) : le contrôle, pièce par
 * pièce, d'un colis qui revient.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/customer-returns`. Des
 * pièces, aucune valeur : ce qu'elles valent est sous
 * `/folie-shop/admin/stock-value/customer-returns`.
 */
@Controller("admin/stock/customer-returns")
@AdminSurface("folie_shop_stock")
export class AdminCustomerReturnsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les 200 derniers ; `?orderLineRef=` : ceux d'une ligne de commande. */
  @Get()
  @AgentRead("Les retours des clients du site de la Folie Shop, par ligne de commande")
  list(
    @Query(new ZodQuery(customerReturnsQuerySchema)) { orderLineRef }: CustomerReturnsQuery,
  ): Promise<readonly CustomerReturnView[]> {
    return this.queries.execute<ListCustomerReturnsQuery, readonly CustomerReturnView[]>(
      new ListCustomerReturnsQuery(orderLineRef ?? null),
    );
  }

  @Get(":id")
  @AgentRead("Un retour client de la Folie Shop : l'état de chaque pièce, sans montant")
  one(@Param("id") id: string): Promise<CustomerReturnView> {
    return this.queries.execute<GetCustomerReturnQuery, CustomerReturnView>(
      new GetCustomerReturnQuery(id),
    );
  }

  /** 404 pour une ligne de commande dont aucune pièce n'est partie. */
  @Post()
  async record(
    @Body(new ZodBody(customerReturnSchema)) body: CustomerReturnBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<RecordCustomerReturnCommand, string>(
      new RecordCustomerReturnCommand(body, staffUserId, intentKey),
    );
    return { id };
  }
}
