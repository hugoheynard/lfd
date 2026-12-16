import type { FolieShopSizeChartView } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../../platform/shared/http/zod-body.pipe.js";
import {
  listedStatusQuerySchema,
  type ListedStatusQuery,
} from "../../../shared/http/reference-payloads.js";
import { ArchiveSizeChartCommand } from "../application/archive-size-chart.js";
import { DeclareSizeChartCommand } from "../application/declare-size-chart.js";
import { DeleteSizeChartCommand } from "../application/delete-size-chart.js";
import { GetSizeChartQuery } from "../application/get-size-chart.js";
import { ListSizeChartsQuery } from "../application/list-size-charts.js";
import { RenameSizeChartCommand } from "../application/rename-size-chart.js";
import { RestoreSizeChartCommand } from "../application/restore-size-chart.js";
import type { SizeChartView } from "../domain/ports/size-chart.reader.js";
import {
  declareSizeChartSchema,
  renameSizeChartSchema,
  type DeclareSizeChartBody,
  type RenameSizeChartBody,
} from "./size-chart-payloads.js";
import { AgentRead } from "../../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les grilles de tailles de la Folie Shop** — la grille elle-même : la
 * lister, la lire, la déclarer, la renommer, l'archiver, la restaurer, la
 * supprimer depuis l'archive (`plan-catalogue.md`, § 5.1 et § 5.7). Ses
 * tailles ont leur contrôleur (`admin-sizes.controller.ts`).
 *
 * Monté sous `/folie-shop` : l'adresse est `/folie-shop/admin/size-charts`.
 */
@Controller("admin/size-charts")
@AdminSurface("folie_shop_catalogue")
export class AdminSizeChartsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les grilles en service (`?status=active`, par défaut) ou archivées. */
  @Get()
  @AgentRead("Les grilles de tailles de la Folie Shop")
  list(
    @Query(new ZodQuery(listedStatusQuerySchema)) query: ListedStatusQuery,
  ): Promise<readonly FolieShopSizeChartView[]> {
    return this.queries.execute<ListSizeChartsQuery, readonly SizeChartView[]>(
      new ListSizeChartsQuery(query.status),
    );
  }

  /** Une grille ; 404 si elle n'existe pas ou a été supprimée. */
  @Get(":id")
  @AgentRead("Une grille de tailles de la Folie Shop")
  one(@Param("id") id: string): Promise<FolieShopSizeChartView> {
    return this.queries.execute<GetSizeChartQuery, SizeChartView>(new GetSizeChartQuery(id));
  }

  @Post()
  async declare(
    @Body(new ZodBody(declareSizeChartSchema)) body: DeclareSizeChartBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DeclareSizeChartCommand, string>(
      new DeclareSizeChartCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Patch(":id/name")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejouée, le même nom laisse la grille telle quelle et ne journalise rien",
  )
  async rename(
    @Param("id") id: string,
    @Body(new ZodBody(renameSizeChartSchema)) body: RenameSizeChartBody,
  ): Promise<void> {
    await this.commands.execute<RenameSizeChartCommand, void>(
      new RenameSizeChartCommand(id, body.name),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : archiver une grille archivée ne fait rien")
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveSizeChartCommand, void>(new ArchiveSizeChartCommand(id));
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : restaurer une grille en service ne fait rien")
  async restore(@Param("id") id: string): Promise<void> {
    await this.commands.execute<RestoreSizeChartCommand, void>(new RestoreSizeChartCommand(id));
  }

  @Post(":id/delete")
  @HttpCode(204)
  @Idempotent(
    "par état : rejouée, la grille supprimée n'existe plus pour aucun geste (404), rien ne s'écrit",
  )
  async remove(@Param("id") id: string): Promise<void> {
    await this.commands.execute<DeleteSizeChartCommand, void>(new DeleteSizeChartCommand(id));
  }
}
