import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../../platform/shared/http/zod-body.pipe.js";
import {
  GetSalesPlanQuery,
  type SalesPlanView,
} from "../../sales-plan/application/get-sales-plan.js";
import {
  GetSellThroughQuery,
  type SellThroughView,
} from "../../sales-plan/application/get-sell-through.js";
import { ArchiveSeasonCommand } from "../application/archive-season.js";
import { ChangeSeasonCommand } from "../application/change-season.js";
import { DeclareSeasonCommand } from "../application/declare-season.js";
import { GetSeasonQuery, type SeasonView } from "../application/get-season.js";
import { ListSeasonsQuery } from "../application/list-seasons.js";
import { RemoveSeasonProductCommand } from "../application/remove-season-product.js";
import { RestoreSeasonCommand } from "../application/restore-season.js";
import { SetSeasonProductCommand } from "../application/set-season-product.js";
import type { SeasonSummary } from "../domain/ports/season.reader.js";
import {
  seasonProductSchema,
  seasonSchema,
  seasonStatusQuerySchema,
  type SeasonBody,
  type SeasonProductBody,
  type SeasonStatusQuery,
} from "./season-payloads.js";

/**
 * **Les saisons de la Folie Shop** (`plan-stock.md`, § 10.3 bis) : leurs dates,
 * leur assortiment et son plan de ventes, ce qui s'écoule.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/purchasing/seasons`. Des
 * pièces, aucun montant : le budget a sa route sous `folie_shop_stock_value`.
 */
@Controller("admin/purchasing/seasons")
@AdminSurface("folie_shop_purchasing")
export class AdminSeasonsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les saisons d'achat de la Folie Shop et leurs dates")
  list(
    @Query(new ZodQuery(seasonStatusQuerySchema)) query: SeasonStatusQuery,
  ): Promise<readonly SeasonSummary[]> {
    return this.queries.execute<ListSeasonsQuery, readonly SeasonSummary[]>(
      new ListSeasonsQuery(query.status),
    );
  }

  @Get(":id")
  @AgentRead("Une saison de la Folie Shop : ses dates et ses produits, avec la quantité visée")
  one(@Param("id") id: string): Promise<SeasonView> {
    return this.queries.execute<GetSeasonQuery, SeasonView>(new GetSeasonQuery(id));
  }

  /** Le plan de ventes, taille par taille, et ce qu'il reste à acheter. */
  @Get(":id/sales-plan")
  @AgentRead(
    "Le plan de ventes d'une saison de la Folie Shop, taille par taille, et ce qu'il reste à acheter",
  )
  salesPlan(@Param("id") id: string): Promise<SalesPlanView> {
    return this.queries.execute<GetSalesPlanQuery, SalesPlanView>(new GetSalesPlanQuery(id));
  }

  /** Vendu sur reçu, par produit et par taille, semaine après semaine. */
  @Get(":id/sell-through")
  @AgentRead(
    "La part vendue de ce qui a été reçu pour une saison de la Folie Shop, semaine après semaine",
  )
  sellThrough(@Param("id") id: string): Promise<SellThroughView> {
    return this.queries.execute<GetSellThroughQuery, SellThroughView>(new GetSellThroughQuery(id));
  }

  @Post()
  async declare(
    @Body(new ZodBody(seasonSchema)) body: SeasonBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DeclareSeasonCommand, string>(
      new DeclareSeasonCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Patch(":id")
  @HttpCode(204)
  @Idempotent("pose un état : les mêmes dates renvoyées ne s'écrivent pas")
  async change(
    @Param("id") id: string,
    @Body(new ZodBody(seasonSchema)) body: SeasonBody,
  ): Promise<void> {
    await this.commands.execute<ChangeSeasonCommand, void>(new ChangeSeasonCommand(id, body));
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : archiver une saison archivée ne fait rien")
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveSeasonCommand, void>(new ArchiveSeasonCommand(id));
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : remettre en service une saison en service ne fait rien")
  async restore(@Param("id") id: string): Promise<void> {
    await this.commands.execute<RestoreSeasonCommand, void>(new RestoreSeasonCommand(id));
  }

  @Put(":id/products/:productId")
  @HttpCode(204)
  @Idempotent("pose un état : la même ligne renvoyée ne s'écrit pas")
  async setProduct(
    @Param("id") id: string,
    @Param("productId") productId: string,
    @Body(new ZodBody(seasonProductSchema)) body: SeasonProductBody,
  ): Promise<void> {
    await this.commands.execute<SetSeasonProductCommand, void>(
      new SetSeasonProductCommand(id, { productId, ...body }),
    );
  }

  @Post(":id/products/:productId/remove")
  @HttpCode(204)
  @Idempotent("par existence : rejoué, le retrait bute sur le produit qu'il a retiré (404)")
  async removeProduct(
    @Param("id") id: string,
    @Param("productId") productId: string,
  ): Promise<void> {
    await this.commands.execute<RemoveSeasonProductCommand, void>(
      new RemoveSeasonProductCommand(id, productId),
    );
  }
}
