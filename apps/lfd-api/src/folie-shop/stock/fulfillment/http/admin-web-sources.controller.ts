import { Body, Controller, Get, HttpCode, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ConfigureWebSourceCommand } from "../application/configure-web-source.js";
import { ListWebSourcesQuery } from "../application/list-web-sources.js";
import type { ShopSource } from "../domain/ports/selling-sources.reader.js";
import { webSourceSchema, type WebSourceBody } from "./web-source-payloads.js";

/**
 * **Ce que chaque boutique ouvre à la vente en ligne** (`plan-stock.md`,
 * § 7.4) : le retrait, l'expédition, son rang et son stock de sécurité.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/web-sources`.
 */
@Controller("admin/stock/web-sources")
@AdminSurface("folie_shop_stock")
export class AdminWebSourcesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead(
    "Ce que chaque boutique de la Folie Shop accepte pour les commandes du site : retrait, expédition, pièces gardées",
  )
  list(): Promise<readonly ShopSource[]> {
    return this.queries.execute<ListWebSourcesQuery, readonly ShopSource[]>(
      new ListWebSourcesQuery(),
    );
  }

  @Put(":locationId")
  @HttpCode(204)
  @Idempotent("pose un état : le même réglage renvoyé ne s'écrit pas")
  async configure(
    @Param("locationId") locationId: string,
    @Body(new ZodBody(webSourceSchema)) body: WebSourceBody,
  ): Promise<void> {
    await this.commands.execute<ConfigureWebSourceCommand, void>(
      new ConfigureWebSourceCommand(locationId, body),
    );
  }
}
