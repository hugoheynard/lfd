import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { AddStockBinCommand } from "../application/add-stock-bin.js";
import { ArchiveStockBinCommand } from "../application/archive-stock-bin.js";
import { ArchiveStockLocationCommand } from "../application/archive-stock-location.js";
import { GetStockLocationQuery } from "../application/get-stock-location.js";
import { ListStockLocationsQuery } from "../application/list-stock-locations.js";
import { OpenOnlineLocationCommand } from "../application/open-online-location.js";
import { OpenPhysicalLocationCommand } from "../application/open-physical-location.js";
import { OpenQuarantineCommand } from "../application/open-quarantine.js";
import { OpenTransitCommand } from "../application/open-transit.js";
import { RenameStockLocationCommand } from "../application/rename-stock-location.js";
import { ReopenStockBinCommand } from "../application/reopen-stock-bin.js";
import { ReopenStockLocationCommand } from "../application/reopen-stock-location.js";
import type { StockLocationView } from "../domain/ports/stock-location.reader.js";
import {
  addStockBinSchema,
  openHostedLocationSchema,
  openPhysicalLocationSchema,
  openTransitSchema,
  renameLocationSchema,
  stockStatusQuerySchema,
  type AddStockBinBody,
  type OpenHostedLocationBody,
  type OpenPhysicalLocationBody,
  type OpenTransitBody,
  type RenameLocationBody,
  type StockStatusQuery,
} from "./stock-location-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

interface Created {
  readonly id: string;
}

/**
 * **Les emplacements du stock de la Folie Shop** et leurs adresses — lister,
 * lire, ouvrir, renommer, ajouter une adresse, archiver, rouvrir (`plan-stock.md`, § 5.1–5.2).
 *
 * Monté sous `/folie-shop` : l'adresse est `/folie-shop/admin/stock/locations`.
 * Aucune valeur n'y paraît : le droit est `folie_shop_stock`.
 */
@Controller("admin/stock/locations")
@AdminSurface("folie_shop_stock")
export class AdminStockLocationsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les emplacements en service (`?status=active`, par défaut) ou archivés. */
  @Get()
  @AgentRead("Les emplacements de stock de la Folie Shop")
  list(
    @Query(new ZodQuery(stockStatusQuerySchema)) query: StockStatusQuery,
  ): Promise<readonly StockLocationView[]> {
    return this.queries.execute<ListStockLocationsQuery, readonly StockLocationView[]>(
      new ListStockLocationsQuery(query.status),
    );
  }

  /** Un emplacement et ses adresses ; 404 s'il n'existe pas. */
  @Get(":id")
  @AgentRead("Un emplacement de stock de la Folie Shop et ses adresses")
  one(@Param("id") id: string): Promise<StockLocationView> {
    return this.queries.execute<GetStockLocationQuery, StockLocationView>(
      new GetStockLocationQuery(id),
    );
  }

  /** Un entrepôt ou une boutique, né avec son adresse `GENERAL`. */
  @Post()
  async openPhysical(
    @Body(new ZodBody(openPhysicalLocationSchema)) body: OpenPhysicalLocationBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<Created> {
    const id = await this.commands.execute<OpenPhysicalLocationCommand, string>(
      new OpenPhysicalLocationCommand(body.kind, body.name, staffUserId, intentKey),
    );
    return { id };
  }

  @Post("online")
  @Idempotent(
    "par unicité : un entrepôt n'héberge qu'un en-ligne actif ; rejouée, l'ouverture bute sur celui qu'elle a ouvert (409)",
  )
  async openOnline(
    @Body(new ZodBody(openHostedLocationSchema)) body: OpenHostedLocationBody,
  ): Promise<Created> {
    const id = await this.commands.execute<OpenOnlineLocationCommand, string>(
      new OpenOnlineLocationCommand(body.name, body.hostId),
    );
    return { id };
  }

  @Post("quarantine")
  async openQuarantine(
    @Body(new ZodBody(openHostedLocationSchema)) body: OpenHostedLocationBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<Created> {
    const id = await this.commands.execute<OpenQuarantineCommand, string>(
      new OpenQuarantineCommand(body.name, body.hostId, staffUserId, intentKey),
    );
    return { id };
  }

  @Post("transit")
  @Idempotent(
    "par unicité : il n'y a qu'un transit ; rejouée, l'ouverture bute sur celui qu'elle a ouvert (409)",
  )
  async openTransit(@Body(new ZodBody(openTransitSchema)) body: OpenTransitBody): Promise<Created> {
    const id = await this.commands.execute<OpenTransitCommand, string>(
      new OpenTransitCommand(body.name),
    );
    return { id };
  }

  @Post(":id/bins")
  @Idempotent(
    "par unicité : un code d'adresse est unique dans l'emplacement ; rejouée, l'ajout bute sur l'adresse qu'il a créée (409)",
  )
  async addBin(
    @Param("id") id: string,
    @Body(new ZodBody(addStockBinSchema)) body: AddStockBinBody,
  ): Promise<Created> {
    const binId = await this.commands.execute<AddStockBinCommand, string>(
      new AddStockBinCommand(id, body.code),
    );
    return { id: binId };
  }

  @Post(":id/bins/:binId/archive")
  @HttpCode(204)
  @Idempotent("pose un état : archiver une adresse archivée ne fait rien")
  async archiveBin(@Param("id") id: string, @Param("binId") binId: string): Promise<void> {
    await this.commands.execute<ArchiveStockBinCommand, void>(
      new ArchiveStockBinCommand(id, binId),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : archiver un emplacement archivé ne fait rien")
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveStockLocationCommand, void>(
      new ArchiveStockLocationCommand(id),
    );
  }

  @Patch(":id/name")
  @HttpCode(204)
  @Idempotent("pose un état : le même nom renvoyé ne s'écrit pas")
  async rename(
    @Param("id") id: string,
    @Body(new ZodBody(renameLocationSchema)) body: RenameLocationBody,
  ): Promise<void> {
    await this.commands.execute<RenameStockLocationCommand, void>(
      new RenameStockLocationCommand(id, body.name),
    );
  }

  @Post(":id/reopen")
  @HttpCode(204)
  @Idempotent("pose un état : rouvrir un emplacement en service ne fait rien")
  async reopen(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ReopenStockLocationCommand, void>(
      new ReopenStockLocationCommand(id),
    );
  }

  @Post(":id/bins/:binId/reopen")
  @HttpCode(204)
  @Idempotent("pose un état : rouvrir une adresse en service ne fait rien")
  async reopenBin(@Param("id") id: string, @Param("binId") binId: string): Promise<void> {
    await this.commands.execute<ReopenStockBinCommand, void>(new ReopenStockBinCommand(id, binId));
  }
}
