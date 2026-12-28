import type {
  FolieEventRecurringCalendarView,
  FolieEventRecurringEventSummaryView,
  FolieEventRecurringEventView,
  FolieEventRecurringPreviewView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { transitionSchema, type TransitionBody } from "../../shared/http/programme-payloads.js";
import { AddDayCommand } from "../application/add-day.js";
import { ChangeRecurringEventCommand } from "../application/change-recurring-event.js";
import { PreviewRecurringChangeQuery } from "../application/preview-recurring-change.js";
import { ChooseDayThemeCommand } from "../application/choose-day-theme.js";
import { DeclareRecurringEventCommand } from "../application/declare-recurring-event.js";
import { GetRecurringCalendarQuery } from "../application/get-recurring-calendar.js";
import { GetRecurringEventQuery } from "../application/get-recurring-event.js";
import { ListRecurringEventsQuery } from "../application/list-recurring-events.js";
import { PrepareDatesCommand } from "../application/prepare-dates.js";
import { ResumeDayCommand } from "../application/resume-day.js";
import { SkipDayCommand } from "../application/skip-day.js";
import {
  changeRecurringEventSchema,
  previewChangeSchema,
  type ChangeRecurringEventBody,
  type PreviewChangeBody,
  dayThemeSchema,
  declareRecurringEventSchema,
  recurringListSchema,
  skipDaySchema,
  type DayThemeBody,
  type DeclareRecurringEventBody,
  type RecurringListQuery,
  type SkipDayBody,
} from "./recurring-payloads.js";

/** Les rendez-vous des sociétés que la personne gère : `/folie-event/admin/recurring-events`. */
@Controller("admin/recurring-events")
@AdminSurface("folie_event_programme")
export class AdminRecurringEventsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les événements récurrents de Folie Events, dans mes sociétés")
  list(
    @Query(new ZodQuery(recurringListSchema)) query: RecurringListQuery,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly FolieEventRecurringEventSummaryView[]> {
    return this.queries.execute<
      ListRecurringEventsQuery,
      readonly FolieEventRecurringEventSummaryView[]
    >(new ListRecurringEventsQuery(query.legalEntityId, staffUserId));
  }

  @Get(":id")
  @AgentRead("Un événement récurrent de Folie Events et ses réglages")
  one(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventRecurringEventView> {
    return this.queries.execute<GetRecurringEventQuery, FolieEventRecurringEventView>(
      new GetRecurringEventQuery(id, staffUserId),
    );
  }

  @Get(":id/calendar")
  @AgentRead("Le calendrier d'un événement récurrent de Folie Events : ses jours et leurs dates")
  calendar(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventRecurringCalendarView> {
    return this.queries.execute<GetRecurringCalendarQuery, FolieEventRecurringCalendarView>(
      new GetRecurringCalendarQuery(id, staffUserId),
    );
  }

  @Post()
  async declare(
    @Body(new ZodBody(declareRecurringEventSchema)) body: DeclareRecurringEventBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DeclareRecurringEventCommand, string>(
      new DeclareRecurringEventCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  /** Ce que le changement ferait à chaque date, sans rien enregistrer. */
  @Post(":id/preview")
  @HttpCode(200)
  @Idempotent("lecture en POST, pour son corps : n'écrit rien")
  preview(
    @Param("id") id: string,
    @Body(new ZodBody(previewChangeSchema)) { version, ...plan }: PreviewChangeBody,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventRecurringPreviewView> {
    return this.queries.execute<PreviewRecurringChangeQuery, FolieEventRecurringPreviewView>(
      new PreviewRecurringChangeQuery(id, plan, version, staffUserId),
    );
  }

  @Put(":id")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejouée, les mêmes réglages ne s'écrivent pas")
  async change(
    @Param("id") id: string,
    @Body(new ZodBody(changeRecurringEventSchema))
    { version, dates, ...plan }: ChangeRecurringEventBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ChangeRecurringEventCommand, void>(
      new ChangeRecurringEventCommand(id, plan, version, dates, staffUserId),
    );
  }

  /** Crée en brouillon les dates à venir qui manquent. */
  @Post(":id/prepare")
  @HttpCode(204)
  @Idempotent("ne crée que les dates manquantes : rejouée, il n'en manque plus")
  async prepare(
    @Param("id") id: string,
    @Body(new ZodBody(transitionSchema)) body: TransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<PrepareDatesCommand, void>(
      new PrepareDatesCommand(id, body.version, staffUserId),
    );
  }

  @Post(":id/slots/:slotId/days/:day/skip")
  @HttpCode(204)
  @Idempotent("pose un état : déjà sauté, rien ne s'écrit")
  async skip(
    @Param("id") id: string,
    @Param("slotId") slotId: string,
    @Param("day") day: string,
    @Body(new ZodBody(skipDaySchema)) { version, evenIfEdited }: SkipDayBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SkipDayCommand, void>(
      new SkipDayCommand({ id, at: { slotId, day }, version, staffUserId }, evenIfEdited),
    );
  }

  @Post(":id/slots/:slotId/days/:day/resume")
  @HttpCode(204)
  @Idempotent("pose un état : déjà repris, rien ne s'écrit")
  async resume(
    @Param("id") id: string,
    @Param("slotId") slotId: string,
    @Param("day") day: string,
    @Body(new ZodBody(transitionSchema)) { version }: TransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ResumeDayCommand, void>(
      new ResumeDayCommand({ id, at: { slotId, day }, version, staffUserId }),
    );
  }

  @Post(":id/slots/:slotId/days/:day/add")
  @HttpCode(204)
  @Idempotent("pose un jour : déjà ajouté, rien ne s'écrit")
  async add(
    @Param("id") id: string,
    @Param("slotId") slotId: string,
    @Param("day") day: string,
    @Body(new ZodBody(transitionSchema)) { version }: TransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<AddDayCommand, void>(
      new AddDayCommand({ id, at: { slotId, day }, version, staffUserId }),
    );
  }

  @Put(":id/slots/:slotId/days/:day/theme")
  @HttpCode(204)
  @Idempotent("pose une valeur : le même thème ne s'écrit pas deux fois")
  async chooseTheme(
    @Param("id") id: string,
    @Param("slotId") slotId: string,
    @Param("day") day: string,
    @Body(new ZodBody(dayThemeSchema)) { version, themeId, evenIfEdited }: DayThemeBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ChooseDayThemeCommand, void>(
      new ChooseDayThemeCommand(
        { id, at: { slotId, day }, version, staffUserId },
        themeId,
        evenIfEdited,
      ),
    );
  }
}
