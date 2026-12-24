import type {
  FolieEventEventPageView,
  FolieEventEventSummaryView,
  FolieEventEventView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { CorrectEventDetailsCommand } from "../application/correct-event-details.js";
import { DraftEventCommand } from "../application/draft-event.js";
import { DuplicateEventCommand } from "../application/duplicate-event.js";
import { GetEventQuery } from "../application/get-event.js";
import type { FolieEventSeatsView } from "../application/event-seats.views.js";
import { GetEventSeatsQuery } from "../application/get-event-seats.js";
import { ListEventsQuery } from "../application/list-events.js";
import { SearchEventsQuery } from "../application/search-events.js";
import { SetEventSessionsCommand } from "../application/set-event-sessions.js";
import { SetOfferQuotaCommand } from "../application/set-offer-quota.js";
import { SetEventTicketTypesCommand } from "../application/set-event-ticket-types.js";
import {
  draftEventSchema,
  duplicateEventSchema,
  eventDetailsSchema,
  eventFilters,
  eventListSchema,
  eventSearchSchema,
  eventSessionsSchema,
  eventTicketTypesSchema,
  offerQuotaSchema,
  type DraftEventBody,
  type DuplicateEventBody,
  type EventDetailsBody,
  type EventListQuery,
  type EventSearchQuery,
  type EventSessionsBody,
  type EventTicketTypesBody,
  type OfferQuotaBody,
} from "./event-payloads.js";

/** Les événements des sociétés que la personne gère. Adresse : `/folie-event/admin/events`. */
@Controller("admin/events")
@AdminSurface("folie_event_programme")
export class AdminTicketedEventsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les événements de Folie Events, dans mes sociétés")
  list(
    @Query(new ZodQuery(eventListSchema)) query: EventListQuery,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly FolieEventEventSummaryView[]> {
    return this.queries.execute<ListEventsQuery, readonly FolieEventEventSummaryView[]>(
      new ListEventsQuery(eventFilters(query), staffUserId),
    );
  }

  /** Avant `:id`, qui la prendrait pour un événement. */
  @Get("search")
  @AgentRead("Les événements de Folie Events page par page, avec leur remplissage")
  search(
    @Query(new ZodQuery(eventSearchSchema)) query: EventSearchQuery,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventEventPageView> {
    return this.queries.execute<SearchEventsQuery, FolieEventEventPageView>(
      new SearchEventsQuery(query, staffUserId),
    );
  }

  @Get(":id")
  @AgentRead("Un événement de Folie Events, ses séances et ses tarifs")
  one(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<FolieEventEventView> {
    return this.queries.execute<GetEventQuery, FolieEventEventView>(
      new GetEventQuery(id, staffUserId),
    );
  }

  @Get(":id/seats")
  @AgentRead(
    "Les places d'un événement de Folie Events : données et restantes, par séance et par tarif",
  )
  seats(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<FolieEventSeatsView> {
    return this.queries.execute<GetEventSeatsQuery, FolieEventSeatsView>(
      new GetEventSeatsQuery(id, staffUserId),
    );
  }

  @Post()
  async draft(
    @Body(new ZodBody(draftEventSchema)) body: DraftEventBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DraftEventCommand, string>(
      new DraftEventCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":id/details")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejouée, la même fiche ne s'écrit ni ne se journalise")
  async correctDetails(
    @Param("id") id: string,
    @Body(new ZodBody(eventDetailsSchema)) body: EventDetailsBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    const { version, ...details } = body;
    await this.commands.execute<CorrectEventDetailsCommand, void>(
      new CorrectEventDetailsCommand(id, details, version, staffUserId),
    );
  }

  @Put(":id/sessions")
  @HttpCode(204)
  @Idempotent("pose une liste : rejouée, les mêmes séances ne s'écrivent pas, neuves comprises")
  async setSessions(
    @Param("id") id: string,
    @Body(new ZodBody(eventSessionsSchema)) body: EventSessionsBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetEventSessionsCommand, void>(
      new SetEventSessionsCommand(id, body.sessions, body.version, staffUserId),
    );
  }

  @Put(":id/ticket-types")
  @HttpCode(204)
  @Idempotent("pose une liste : rejouée, les mêmes tarifs ne s'écrivent pas, neufs compris")
  async setTicketTypes(
    @Param("id") id: string,
    @Body(new ZodBody(eventTicketTypesSchema)) body: EventTicketTypesBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetEventTicketTypesCommand, void>(
      new SetEventTicketTypesCommand(id, body.ticketTypes, body.version, staffUserId),
    );
  }

  /** Le nombre de billets que l'équipe peut offrir pour l'événement, et par personne. */
  @Put(":id/offer-quota")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, le même quota ne s'écrit ni ne se journalise")
  async setOfferQuota(
    @Param("id") id: string,
    @Body(new ZodBody(offerQuotaSchema)) body: OfferQuotaBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetOfferQuotaCommand, void>(
      new SetOfferQuotaCommand(id, body, body.version, staffUserId),
    );
  }

  /** Un brouillon isolé au même contenu, à un autre jour ou dans une autre société. */
  @Post(":id/duplicate")
  async duplicate(
    @Param("id") id: string,
    @Body(new ZodBody(duplicateEventSchema)) body: DuplicateEventBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const copyId = await this.commands.execute<DuplicateEventCommand, string>(
      new DuplicateEventCommand(id, body, staffUserId, intentKey),
    );
    return { id: copyId };
  }
}
