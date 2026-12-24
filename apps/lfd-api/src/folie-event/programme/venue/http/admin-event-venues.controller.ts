import type { FolieEventVenueView } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import {
  programmeListSchema,
  transitionSchema,
  type ProgrammeListFilters,
  type TransitionBody,
} from "../../shared/http/programme-payloads.js";
import { ArchiveVenueCommand } from "../application/archive-venue.js";
import { CorrectVenueCommand } from "../application/correct-venue.js";
import { DeclareVenueCommand } from "../application/declare-venue.js";
import { GetVenueQuery } from "../application/get-venue.js";
import { ListVenuesQuery } from "../application/list-venues.js";
import { RestoreVenueCommand } from "../application/restore-venue.js";
import {
  correctVenueSchema,
  declareVenueSchema,
  type CorrectVenueBody,
  type DeclareVenueBody,
} from "./venue-payloads.js";

/** Les lieux des sociétés que la personne gère. Adresse : `/folie-event/admin/venues`. */
@Controller("admin/venues")
@AdminSurface("folie_event_programme")
export class AdminEventVenuesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les lieux de Folie Events, dans mes sociétés")
  list(
    @Query(new ZodQuery(programmeListSchema)) filters: ProgrammeListFilters,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly FolieEventVenueView[]> {
    return this.queries.execute<ListVenuesQuery, readonly FolieEventVenueView[]>(
      new ListVenuesQuery(filters, staffUserId),
    );
  }

  @Get(":id")
  @AgentRead("Un lieu de Folie Events")
  one(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<FolieEventVenueView> {
    return this.queries.execute<GetVenueQuery, FolieEventVenueView>(
      new GetVenueQuery(id, staffUserId),
    );
  }

  @Post()
  async declare(
    @Body(new ZodBody(declareVenueSchema)) body: DeclareVenueBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const { legalEntityId, ...details } = body;
    const id = await this.commands.execute<DeclareVenueCommand, string>(
      new DeclareVenueCommand(legalEntityId, details, staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":id")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejouée, la même fiche ne s'écrit ni ne se journalise")
  async correct(
    @Param("id") id: string,
    @Body(new ZodBody(correctVenueSchema)) body: CorrectVenueBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    const { version, ...details } = body;
    await this.commands.execute<CorrectVenueCommand, void>(
      new CorrectVenueCommand(id, details, version, staffUserId),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : déjà archivé, rien ne s'écrit")
  async archive(
    @Param("id") id: string,
    @Body(new ZodBody(transitionSchema)) body: TransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ArchiveVenueCommand, void>(
      new ArchiveVenueCommand(id, body.version, staffUserId),
    );
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : déjà en service, rien ne s'écrit")
  async restore(
    @Param("id") id: string,
    @Body(new ZodBody(transitionSchema)) body: TransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RestoreVenueCommand, void>(
      new RestoreVenueCommand(id, body.version, staffUserId),
    );
  }
}
