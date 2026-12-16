import { Body, Controller, Get, HttpCode, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import type { Labelled } from "../../../catalogue/channels/index.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ListReplenishmentRulesQuery } from "../application/list-replenishment-rules.js";
import { SetProductReplenishmentCommand } from "../application/set-product-replenishment.js";
import { SetReplenishmentRulesCommand } from "../application/set-replenishment-rules.js";
import { WithdrawReplenishmentRulesCommand } from "../application/withdraw-replenishment-rules.js";
import type { ReplenishmentRuleView } from "../domain/ports/replenishment-rule.reader.js";
import {
  rulesQuerySchema,
  setProductRulesSchema,
  setRulesSchema,
  withdrawRulesSchema,
  type RulesQuery,
  type SetProductRulesBody,
  type SetRulesBody,
  type WithdrawRulesBody,
} from "./replenishment-payloads.js";

/**
 * **Les seuils de réassort** (`plan-stock.md`, § 10.1) : le minimum et la
 * cible d'un article à un point de vente.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/replenishment-rules`.
 * Des pièces, aucune valeur.
 */
@Controller("admin/stock/replenishment-rules")
@AdminSurface("folie_shop_stock")
export class AdminReplenishmentRulesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les seuils de réassort de la Folie Shop, par boutique et par article")
  list(
    @Query(new ZodQuery(rulesQuerySchema)) query: RulesQuery,
  ): Promise<readonly Labelled<ReplenishmentRuleView>[]> {
    return this.queries.execute<
      ListReplenishmentRulesQuery,
      readonly Labelled<ReplenishmentRuleView>[]
    >(new ListReplenishmentRulesQuery(query.locationId));
  }

  /** SKU par SKU ; ceux qui ne sont pas cités gardent leur seuil. */
  @Put()
  @HttpCode(204)
  @Idempotent("pose un état : les mêmes seuils renvoyés ne s'écrivent pas")
  async set(@Body(new ZodBody(setRulesSchema)) body: SetRulesBody): Promise<void> {
    await this.commands.execute<SetReplenishmentRulesCommand, void>(
      new SetReplenishmentRulesCommand(body.locationId, body.lines),
    );
  }

  /** Le même seuil pour toutes les déclinaisons actives d'un produit. */
  @Put("product")
  @HttpCode(204)
  @Idempotent("pose un état : les mêmes seuils renvoyés ne s'écrivent pas")
  async setForProduct(
    @Body(new ZodBody(setProductRulesSchema)) body: SetProductRulesBody,
  ): Promise<void> {
    const { locationId, productId, minimum, target } = body;
    await this.commands.execute<SetProductReplenishmentCommand, void>(
      new SetProductReplenishmentCommand(locationId, productId, minimum, target),
    );
  }

  @Post("withdraw")
  @HttpCode(204)
  @Idempotent("pose un état : un seuil déjà retiré ne se retire pas deux fois")
  async withdraw(@Body(new ZodBody(withdrawRulesSchema)) body: WithdrawRulesBody): Promise<void> {
    await this.commands.execute<WithdrawReplenishmentRulesCommand, void>(
      new WithdrawReplenishmentRulesCommand(body.locationId, body.skus),
    );
  }
}
