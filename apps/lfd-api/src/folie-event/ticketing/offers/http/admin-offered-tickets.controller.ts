import { Body, Controller, Get, Param, Post, UseInterceptors } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { GetOfferReportQuery } from "../application/get-offer-report.js";
import { OfferTicketsCommand } from "../application/offer-tickets.js";
import type {
  FolieEventOfferedTicketsView,
  FolieEventOfferReportView,
} from "../application/offer.views.js";
import { offerTicketsSchema, type OfferTicketsBody } from "./offer-payloads.js";

/**
 * Les billets offerts d'un événement (`plan-e2.md`, § 5.5 et § 8.2), sous
 * `/folie-event/admin/events` : le droit des inscrits, et le mur entre
 * sociétés — un événement d'une autre société répond 404.
 */
@Controller("admin/events")
@AdminSurface("folie_event_guests")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminOfferedTicketsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** À une personne ou à une liste, tout ou rien. */
  @Post(":id/offered-tickets")
  async offer(
    @Param("id") id: string,
    @Body(new ZodBody(offerTicketsSchema)) body: OfferTicketsBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<FolieEventOfferedTicketsView> {
    const ticketIds = await this.commands.execute<OfferTicketsCommand, readonly string[]>(
      new OfferTicketsCommand(id, body, staffUserId, intentKey),
    );
    return { ticketIds };
  }

  @Get(":id/offer-report")
  @AgentRead(
    "Le bilan des billets offerts d'un événement de Folie Events : combien, par motif et par personne de l'équipe, à quelle valeur",
  )
  report(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventOfferReportView> {
    return this.queries.execute<GetOfferReportQuery, FolieEventOfferReportView>(
      new GetOfferReportQuery(id, staffUserId),
    );
  }
}
