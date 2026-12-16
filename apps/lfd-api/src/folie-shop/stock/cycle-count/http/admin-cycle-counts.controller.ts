import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { GetCountCadenceQuery } from "../application/get-count-cadence.js";
import {
  GetCycleCountListQuery,
  type CycleCountListView,
} from "../application/get-cycle-count-list.js";
import { OpenCycleCountCommand } from "../application/open-cycle-count.js";
import { SetCountCadenceCommand } from "../application/set-count-cadence.js";
import type { CountCadenceSnapshot } from "../domain/entities/count-cadence.js";
import {
  countCadenceSchema,
  cycleListQuerySchema,
  openCycleCountSchema,
  type CountCadenceBody,
  type CycleListQuery,
  type OpenCycleCountBody,
} from "./cycle-count-payloads.js";

/**
 * **L'inventaire tournant** (`plan-stock.md`, § 10.4) : ses fréquences, la liste
 * du jour d'un entrepôt, et le geste qui en ouvre l'inventaire.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/cycle-counts`. La classe
 * d'un article se lit, jamais le coût qui l'a donnée.
 */
@Controller("admin/stock/cycle-counts")
@AdminSurface("folie_shop_stock")
export class AdminCycleCountsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get("cadence")
  @AgentRead("Tous les combien de mois la Folie Shop compte ses articles, selon leur importance")
  cadence(): Promise<CountCadenceSnapshot> {
    return this.queries.execute<GetCountCadenceQuery, CountCadenceSnapshot>(
      new GetCountCadenceQuery(),
    );
  }

  @Put("cadence")
  @HttpCode(204)
  @Idempotent("pose un état : les mêmes fréquences renvoyées ne s'écrivent pas")
  async setCadence(@Body(new ZodBody(countCadenceSchema)) body: CountCadenceBody): Promise<void> {
    await this.commands.execute<SetCountCadenceCommand, void>(new SetCountCadenceCommand(body));
  }

  /** La liste du jour, le plus pressé d'abord. */
  @Get("warehouses/:id")
  @AgentRead("Les articles à compter aujourd'hui dans un entrepôt de la Folie Shop")
  list(
    @Param("id") id: string,
    @Query(new ZodQuery(cycleListQuerySchema)) query: CycleListQuery,
  ): Promise<CycleCountListView> {
    return this.queries.execute<GetCycleCountListQuery, CycleCountListView>(
      new GetCycleCountListQuery(id, query.limit),
    );
  }

  /** Rend l'identifiant de l'inventaire ouvert. */
  @Post("open")
  async open(
    @Body(new ZodBody(openCycleCountSchema)) body: OpenCycleCountBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<OpenCycleCountCommand, string>(
      new OpenCycleCountCommand(body, staffUserId, intentKey),
    );
    return { id };
  }
}
