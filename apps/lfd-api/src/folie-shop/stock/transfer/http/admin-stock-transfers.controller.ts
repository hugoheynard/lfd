import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { CancelTransferCommand } from "../application/cancel-transfer.js";
import { ChangeTransferArrivalCommand } from "../application/change-transfer-arrival.js";
import { DraftTransferCommand } from "../application/draft-transfer.js";
import { GetTransferQuery, type NamedTransferView } from "../application/get-transfer.js";
import { ListTransfersQuery } from "../application/list-transfers.js";
import { PrepareTransferCommand } from "../application/prepare-transfer.js";
import { RemoveTransferLineCommand } from "../application/remove-transfer-line.js";
import { ReopenTransferCommand } from "../application/reopen-transfer.js";
import { SetTransferLineCommand } from "../application/set-transfer-line.js";
import { ShipTransferCommand } from "../application/ship-transfer.js";
import type { TransferSummaryView } from "../application/transfer-view.js";
import {
  draftTransferSchema,
  statusesOf,
  transferArrivalSchema,
  transferLineSchema,
  transferStatusQuerySchema,
  type DraftTransferBody,
  type TransferArrivalBody,
  type TransferLineBody,
  type TransferStatusQuery,
} from "./transfer-payloads.js";

/**
 * **Les transferts de la Folie Shop** — le brouillon et ses étapes
 * (`plan-stock.md`, § 5.7). Les deux comptages ont leur contrôleur.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/transfers`. Des pièces,
 * aucune valeur : le droit est `folie_shop_stock`.
 */
@Controller("admin/stock/transfers")
@AdminSurface("folie_shop_stock")
export class AdminStockTransfersController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Ceux en cours (`?status=open`, par défaut), ou d'un seul état. */
  @Get()
  @AgentRead("Les transferts de la Folie Shop entre emplacements, par état")
  list(
    @Query(new ZodQuery(transferStatusQuerySchema)) query: TransferStatusQuery,
  ): Promise<readonly TransferSummaryView[]> {
    return this.queries.execute<ListTransfersQuery, readonly TransferSummaryView[]>(
      new ListTransfersQuery(statusesOf(query)),
    );
  }

  @Get(":id")
  @AgentRead("Un transfert de la Folie Shop : son trajet, ses pièces et ce qui est arrivé")
  one(@Param("id") id: string): Promise<NamedTransferView> {
    return this.queries.execute<GetTransferQuery, NamedTransferView>(new GetTransferQuery(id));
  }

  @Post()
  async draft(
    @Body(new ZodBody(draftTransferSchema)) body: DraftTransferBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DraftTransferCommand, string>(
      new DraftTransferCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":id/lines/:sku")
  @HttpCode(204)
  @Idempotent("pose une valeur : la même quantité ne change rien")
  async setLine(
    @Param("id") id: string,
    @Param("sku") sku: string,
    @Body(new ZodBody(transferLineSchema)) body: TransferLineBody,
  ): Promise<void> {
    await this.commands.execute<SetTransferLineCommand, void>(
      new SetTransferLineCommand(id, sku, body.quantity),
    );
  }

  @Delete(":id/lines/:sku")
  @HttpCode(204)
  @Idempotent("pose un état : une ligne déjà retirée n'est plus demandée (409)")
  async removeLine(@Param("id") id: string, @Param("sku") sku: string): Promise<void> {
    await this.commands.execute<RemoveTransferLineCommand, void>(
      new RemoveTransferLineCommand(id, sku),
    );
  }

  @Put(":id/expected-arrival")
  @HttpCode(204)
  @Idempotent("pose une valeur : le même jour ne change rien")
  async changeArrival(
    @Param("id") id: string,
    @Body(new ZodBody(transferArrivalSchema)) body: TransferArrivalBody,
  ): Promise<void> {
    await this.commands.execute<ChangeTransferArrivalCommand, void>(
      new ChangeTransferArrivalCommand(id, body.expectedArrivalOn),
    );
  }

  /** Réserve les pièces à l'origine. */
  @Post(":id/prepare")
  @HttpCode(204)
  @Idempotent("un transfert préparé ne se prépare pas deux fois : le rejeu est refusé (409)")
  async prepare(@Param("id") id: string): Promise<void> {
    await this.commands.execute<PrepareTransferCommand, void>(new PrepareTransferCommand(id));
  }

  /** Revient au brouillon et relâche les réservations : des pièces ne se trouvent pas. */
  @Post(":id/reopen")
  @HttpCode(204)
  @Idempotent("un brouillon ne se rouvre pas : le rejeu est refusé (409)")
  async reopen(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ReopenTransferCommand, void>(new ReopenTransferCommand(id));
  }

  /** Définitif : les pièces prélevées passent au transit. */
  @Post(":id/ship")
  @HttpCode(204)
  @Idempotent("un transfert expédié ne s'expédie pas deux fois : le rejeu est refusé (409)")
  async ship(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ShipTransferCommand, void>(new ShipTransferCommand(id));
  }

  @Post(":id/cancel")
  @HttpCode(204)
  @Idempotent("un transfert annulé ne s'annule pas deux fois : le rejeu est refusé (409)")
  async cancel(@Param("id") id: string): Promise<void> {
    await this.commands.execute<CancelTransferCommand, void>(new CancelTransferCommand(id));
  }
}
