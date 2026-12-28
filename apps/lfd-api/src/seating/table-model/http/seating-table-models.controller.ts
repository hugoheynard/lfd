import type { SeatingTableModelView } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { AddSeatingTableModelCommand } from "../application/add-table-model.js";
import { ArchiveSeatingTableModelCommand } from "../application/archive-table-model.js";
import { CorrectSeatingTableModelCommand } from "../application/correct-table-model.js";
import { ListSeatingTableModelsQuery } from "../application/list-table-models.js";
import { RestoreSeatingTableModelCommand } from "../application/restore-table-model.js";
import {
  addTableModelSchema,
  correctTableModelSchema,
  tableModelFiltersSchema,
  tableModelTransitionSchema,
  type AddTableModelBody,
  type CorrectTableModelBody,
  type TableModelFilters,
  type TableModelTransitionBody,
} from "./table-model-payloads.js";

/** La bibliothèque de tables des lieux que la personne gère. Adresse : `/seating/table-models`. */
@Controller("table-models")
@AdminSurface("seating_plans")
export class SeatingTableModelsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les modèles de table d'un lieu : dimensions, places et répartition")
  list(
    @Query(new ZodQuery(tableModelFiltersSchema)) { placeType, placeId }: TableModelFilters,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly SeatingTableModelView[]> {
    return this.queries.execute<ListSeatingTableModelsQuery, readonly SeatingTableModelView[]>(
      new ListSeatingTableModelsQuery({ type: placeType, id: placeId }, staffUserId),
    );
  }

  @Post()
  async add(
    @Body(new ZodBody(addTableModelSchema)) { place, ...description }: AddTableModelBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<AddSeatingTableModelCommand, string>(
      new AddSeatingTableModelCommand(place, description, staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":id")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejoué, le même modèle ne s'écrit ni ne se journalise")
  async correct(
    @Param("id") id: string,
    @Body(new ZodBody(correctTableModelSchema)) { version, ...description }: CorrectTableModelBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<CorrectSeatingTableModelCommand, void>(
      new CorrectSeatingTableModelCommand(id, description, version, staffUserId),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : déjà archivé, rien ne s'écrit")
  async archive(
    @Param("id") id: string,
    @Body(new ZodBody(tableModelTransitionSchema)) { version }: TableModelTransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ArchiveSeatingTableModelCommand, void>(
      new ArchiveSeatingTableModelCommand(id, version, staffUserId),
    );
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : déjà en service, rien ne s'écrit")
  async restore(
    @Param("id") id: string,
    @Body(new ZodBody(tableModelTransitionSchema)) { version }: TableModelTransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RestoreSeatingTableModelCommand, void>(
      new RestoreSeatingTableModelCommand(id, version, staffUserId),
    );
  }
}
