import type { FolieEventThemeView } from "@lfd/backoffice-contracts";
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
import { ArchiveThemeCommand } from "../application/archive-theme.js";
import { CorrectThemeCommand } from "../application/correct-theme.js";
import { DeclareThemeCommand } from "../application/declare-theme.js";
import { DuplicateThemeCommand } from "../application/duplicate-theme.js";
import { GetThemeQuery } from "../application/get-theme.js";
import { ListThemesQuery } from "../application/list-themes.js";
import { RestoreThemeCommand } from "../application/restore-theme.js";
import {
  correctThemeSchema,
  declareThemeSchema,
  duplicateThemeSchema,
  type CorrectThemeBody,
  type DeclareThemeBody,
  type DuplicateThemeBody,
} from "./theme-payloads.js";

/** Les thèmes des sociétés que la personne gère. Adresse : `/folie-event/admin/themes`. */
@Controller("admin/themes")
@AdminSurface("folie_event_programme")
export class AdminEventThemesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les thèmes de Folie Events, dans mes sociétés")
  list(
    @Query(new ZodQuery(programmeListSchema)) filters: ProgrammeListFilters,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly FolieEventThemeView[]> {
    return this.queries.execute<ListThemesQuery, readonly FolieEventThemeView[]>(
      new ListThemesQuery(filters, staffUserId),
    );
  }

  @Get(":id")
  @AgentRead("Un thème de Folie Events")
  one(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<FolieEventThemeView> {
    return this.queries.execute<GetThemeQuery, FolieEventThemeView>(
      new GetThemeQuery(id, staffUserId),
    );
  }

  @Post()
  async declare(
    @Body(new ZodBody(declareThemeSchema)) body: DeclareThemeBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const { legalEntityId, ...details } = body;
    const id = await this.commands.execute<DeclareThemeCommand, string>(
      new DeclareThemeCommand(legalEntityId, details, staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":id")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejouée, la même fiche ne s'écrit ni ne se journalise")
  async correct(
    @Param("id") id: string,
    @Body(new ZodBody(correctThemeSchema)) body: CorrectThemeBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    const { version, ...details } = body;
    await this.commands.execute<CorrectThemeCommand, void>(
      new CorrectThemeCommand(id, details, version, staffUserId),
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
    await this.commands.execute<ArchiveThemeCommand, void>(
      new ArchiveThemeCommand(id, body.version, staffUserId),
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
    await this.commands.execute<RestoreThemeCommand, void>(
      new RestoreThemeCommand(id, body.version, staffUserId),
    );
  }

  /** Une copie dans une autre société. */
  @Post(":id/duplicate")
  async duplicate(
    @Param("id") id: string,
    @Body(new ZodBody(duplicateThemeSchema)) body: DuplicateThemeBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const copyId = await this.commands.execute<DuplicateThemeCommand, string>(
      new DuplicateThemeCommand(id, body.legalEntityId, staffUserId, intentKey),
    );
    return { id: copyId };
  }
}
