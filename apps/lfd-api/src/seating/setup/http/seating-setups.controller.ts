import type { SeatingSetupView } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { ArchiveSeatingSetupCommand } from "../application/archive-setup.js";
import { CorrectSeatingSetupCommand } from "../application/correct-setup.js";
import { GetSeatingSetupQuery } from "../application/get-setup.js";
import { RestoreSeatingSetupCommand } from "../application/restore-setup.js";
import {
  correctSetupSchema,
  setupTransitionSchema,
  type CorrectSetupBody,
  type SetupTransitionBody,
} from "./setup-payloads.js";

/** Une mise en place, par son identifiant. Adresse : `/seating/setups/:id`. */
@Controller("setups")
@AdminSurface("seating_plans")
export class SeatingSetupsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(":id")
  @AgentRead("Une mise en place d'un espace et ses tables")
  one(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<SeatingSetupView> {
    return this.queries.execute<GetSeatingSetupQuery, SeatingSetupView>(
      new GetSeatingSetupQuery(id, staffUserId),
    );
  }

  @Put(":id")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejouée, la même mise en place ne s'écrit ni ne se journalise")
  async correct(
    @Param("id") id: string,
    @Body(new ZodBody(correctSetupSchema)) { version, ...drawing }: CorrectSetupBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<CorrectSeatingSetupCommand, void>(
      new CorrectSeatingSetupCommand(id, drawing, version, staffUserId),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : déjà archivée, rien ne s'écrit")
  async archive(
    @Param("id") id: string,
    @Body(new ZodBody(setupTransitionSchema)) { version }: SetupTransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ArchiveSeatingSetupCommand, void>(
      new ArchiveSeatingSetupCommand(id, version, staffUserId),
    );
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : déjà en service, rien ne s'écrit")
  async restore(
    @Param("id") id: string,
    @Body(new ZodBody(setupTransitionSchema)) { version }: SetupTransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RestoreSeatingSetupCommand, void>(
      new RestoreSeatingSetupCommand(id, version, staffUserId),
    );
  }
}
