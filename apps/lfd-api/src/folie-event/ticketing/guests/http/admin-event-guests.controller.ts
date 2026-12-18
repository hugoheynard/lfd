import type { FolieEventGuestsPageView } from "../application/guest.views.js";
import { Controller, Get, Param, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ListEventGuestsQuery } from "../application/list-event-guests.js";
import { guestListSchema, type GuestListQuery } from "./guest-payloads.js";

/**
 * Les inscrits d'un événement (`plan-e2.md`, § 8.2), sous
 * `/folie-event/admin/events` : le droit des inscrits, et le mur entre
 * sociétés — un événement d'une autre société répond 404.
 */
@Controller("admin/events")
@AdminSurface("folie_event_guests")
export class AdminEventGuestsController {
  constructor(private readonly queries: QueryBus) {}

  @Get(":id/guests")
  @AgentRead(
    "Les inscrits et les invités d'un événement de Folie Event, avec leurs billets ; recherche par nom ou e-mail",
  )
  list(
    @Param("id") id: string,
    @Query(new ZodQuery(guestListSchema)) { q, offset, limit }: GuestListQuery,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventGuestsPageView> {
    return this.queries.execute<ListEventGuestsQuery, FolieEventGuestsPageView>(
      new ListEventGuestsQuery(id, { text: q ?? null, offset, limit }, staffUserId),
    );
  }
}
