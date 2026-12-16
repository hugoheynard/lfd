import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { AddLandedCostCommand } from "../application/add-landed-cost.js";
import { AddLateLandedCostCommand } from "../application/add-late-landed-cost.js";
import { GetLandedCostsQuery } from "../application/get-landed-costs.js";
import { ReverseLateLandedCostCommand } from "../application/reverse-late-landed-cost.js";
import { WithdrawLandedCostCommand } from "../application/withdraw-landed-cost.js";
import type { LandedCostsView } from "../domain/ports/landed-costs.reader.js";
import {
  addLandedCostSchema,
  reverseLandedCostSchema,
  type AddLandedCostBody,
  type ReverseLandedCostBody,
} from "./landed-cost-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les frais d'approche d'un conteneur** — les lire, en ajouter, en retirer
 * (`plan-stock.md`, § 4.5). En centimes d'euro, ce qui a été payé.
 *
 * À part des conteneurs parce que le coût est une information de direction
 * (§ 2) : le droit est `folie_shop_stock_value`. Monté sous `/folie-shop` :
 * `/folie-shop/admin/purchasing/shipment-costs`.
 */
@Controller("admin/purchasing/shipment-costs")
@AdminSurface("folie_shop_stock_value")
export class AdminLandedCostsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(":shipmentId")
  @AgentRead("Les frais d'approche d'un conteneur de la Folie Shop")
  of(@Param("shipmentId") shipmentId: string): Promise<LandedCostsView> {
    return this.queries.execute<GetLandedCostsQuery, LandedCostsView>(
      new GetLandedCostsQuery(shipmentId),
    );
  }

  @Post(":shipmentId")
  async add(
    @Param("shipmentId") shipmentId: string,
    @Body(new ZodBody(addLandedCostSchema)) body: AddLandedCostBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<AddLandedCostCommand, string>(
      new AddLandedCostCommand(shipmentId, body, staffUserId, intentKey),
    );
    return { id };
  }

  /** Un frais connu après la réception : il revalorise le stock, et se contre-passe au lieu de se retirer. */
  @Post(":shipmentId/late")
  async addLate(
    @Param("shipmentId") shipmentId: string,
    @Body(new ZodBody(addLandedCostSchema)) body: AddLandedCostBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<AddLateLandedCostCommand, string>(
      new AddLateLandedCostCommand(shipmentId, body, staffUserId, intentKey),
    );
    return { id };
  }

  /** Un frais tardif saisi par erreur : le stock reprend l'opposé de ce qu'il avait écrit. */
  @Post(":shipmentId/:costId/reverse")
  @HttpCode(204)
  @Idempotent("un frais ne se contre-passe pas deux fois : le rejeu est refusé (409)")
  async reverse(
    @Param("shipmentId") shipmentId: string,
    @Param("costId") costId: string,
    @Body(new ZodBody(reverseLandedCostSchema)) body: ReverseLandedCostBody,
  ): Promise<void> {
    await this.commands.execute<ReverseLateLandedCostCommand, void>(
      new ReverseLateLandedCostCommand(shipmentId, costId, body.reason),
    );
  }

  @Post(":shipmentId/:costId/withdraw")
  @HttpCode(204)
  @Idempotent("pose un état : retirer un frais retiré ne fait rien")
  async withdraw(
    @Param("shipmentId") shipmentId: string,
    @Param("costId") costId: string,
  ): Promise<void> {
    await this.commands.execute<WithdrawLandedCostCommand, void>(
      new WithdrawLandedCostCommand(shipmentId, costId),
    );
  }
}
