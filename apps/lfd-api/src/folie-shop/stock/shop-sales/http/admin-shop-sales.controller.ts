import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { GetShopSalesQuery } from "../application/get-shop-sales.js";
import { ListShopSalesQuery } from "../application/list-shop-sales.js";
import { RecordShopSalesCommand } from "../application/record-shop-sales.js";
import type { NamedShopSalesDetail } from "../application/shop-sales-view.js";
import {
  recordShopSalesSchema,
  shopSalesQuerySchema,
  type RecordShopSalesBody,
  type ShopSalesQuery,
} from "./shop-sales-payloads.js";

/**
 * **Les ventes des boutiques, saisies** (`plan-stock.md`, § 8) : leur caisse
 * est hors du système, un lot par jour fait descendre leur stock.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/shop-sales`. Des pièces,
 * aucun montant : le droit est `folie_shop_stock`.
 */
@Controller("admin/stock/shop-sales")
@AdminSurface("folie_shop_stock")
export class AdminShopSalesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Tous les lots, ou ceux d'une boutique (`?locationId=`). */
  @Get()
  @AgentRead("Les ventes saisies des boutiques de la Folie Shop, jour par jour, en pièces")
  list(
    @Query(new ZodQuery(shopSalesQuerySchema)) query: ShopSalesQuery,
  ): Promise<readonly NamedShopSalesDetail[]> {
    return this.queries.execute<ListShopSalesQuery, readonly NamedShopSalesDetail[]>(
      new ListShopSalesQuery(query.locationId ?? null),
    );
  }

  @Get(":id")
  @AgentRead("Les ventes saisies d'une boutique de la Folie Shop pour un jour, article par article")
  one(@Param("id") id: string): Promise<NamedShopSalesDetail> {
    return this.queries.execute<GetShopSalesQuery, NamedShopSalesDetail>(new GetShopSalesQuery(id));
  }

  /** Relire le lot dit ce qui est sorti, ce qui manquait, et les promesses relâchées. */
  @Post()
  async record(
    @Body(new ZodBody(recordShopSalesSchema)) body: RecordShopSalesBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<RecordShopSalesCommand, string>(
      new RecordShopSalesCommand(body, staffUserId, intentKey),
    );
    return { id };
  }
}
