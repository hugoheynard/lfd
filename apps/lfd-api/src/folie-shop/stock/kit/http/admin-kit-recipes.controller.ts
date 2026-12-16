import { Body, Controller, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ArchiveKitRecipeCommand } from "../application/archive-kit-recipe.js";
import { DeclareKitRecipeCommand } from "../application/declare-kit-recipe.js";
import { GetKitRecipeQuery } from "../application/get-kit-recipe.js";
import type { KitRecipeView } from "../application/kit-recipe-view.js";
import { ListKitRecipesQuery } from "../application/list-kit-recipes.js";
import {
  declareKitRecipeSchema,
  kitRecipesQuerySchema,
  type DeclareKitRecipeBody,
  type KitRecipesQuery,
} from "./kit-payloads.js";

/**
 * **Les recettes des kits** (`plan-stock.md`, § 7.5) : elles se déclarent et
 * s'archivent, jamais elles ne changent.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/kit-recipes`. Aucun
 * montant : le droit est `folie_shop_stock`.
 */
@Controller("admin/stock/kit-recipes")
@AdminSurface("folie_shop_stock")
export class AdminKitRecipesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les recettes en service, ou `?status=archived`. */
  @Get()
  @AgentRead("Les recettes de kits de la Folie Shop, en service ou archivées")
  list(
    @Query(new ZodQuery(kitRecipesQuerySchema)) query: KitRecipesQuery,
  ): Promise<readonly KitRecipeView[]> {
    return this.queries.execute<ListKitRecipesQuery, readonly KitRecipeView[]>(
      new ListKitRecipesQuery(query.status),
    );
  }

  @Get(":id")
  @AgentRead("Une recette de kit de la Folie Shop et ses composants")
  one(@Param("id") id: string): Promise<KitRecipeView> {
    return this.queries.execute<GetKitRecipeQuery, KitRecipeView>(new GetKitRecipeQuery(id));
  }

  @Post()
  async declare(
    @Body(new ZodBody(declareKitRecipeSchema)) body: DeclareKitRecipeBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DeclareKitRecipeCommand, string>(
      new DeclareKitRecipeCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : archiver une recette archivée ne fait rien")
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveKitRecipeCommand, void>(new ArchiveKitRecipeCommand(id));
  }
}
