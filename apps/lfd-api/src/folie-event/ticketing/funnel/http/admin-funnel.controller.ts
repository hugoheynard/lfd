import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import type { FolieEventFunnelView } from "../application/funnel.views.js";
import { GetEventFunnelQuery } from "../application/get-event-funnel.js";

/**
 * **Le parcours d'achat** (`plan-e4.md`, § 5.7), sous `/folie-event/admin` :
 * le droit des inscrits, qui lit déjà la vente de l'événement (« À
 * rembourser »), et le mur entre sociétés — un événement d'une autre société
 * répond 404.
 */
@Controller("admin")
@AdminSurface("folie_event_guests")
export class AdminFunnelController {
  constructor(private readonly queries: QueryBus) {}

  @Get("events/:id/funnel")
  @AgentRead(
    "Le parcours d'achat d'un événement de Folie Event, sans personne : combien ont vu, choisi, gardé, payé, laissé échoir ou vu leur paiement refusé, par séance et par jour",
  )
  funnel(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventFunnelView> {
    return this.queries.execute<GetEventFunnelQuery, FolieEventFunnelView>(
      new GetEventFunnelQuery(id, staffUserId),
    );
  }
}
