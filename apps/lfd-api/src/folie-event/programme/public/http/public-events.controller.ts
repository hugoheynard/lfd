import type {
  FolieEventPublicAvailabilityView,
  FolieEventPublicEventSummaryView,
  FolieEventPublicEventView,
} from "../application/public-event.views.js";
import { Controller, Get, Header, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { GetPublicAvailabilityQuery } from "../application/get-public-availability.js";
import { GetPublicEventQuery } from "../application/get-public-event.js";
import { ListPublicEventsQuery } from "../application/list-public-events.js";

/**
 * **Les soirées, pour le public** (`plan-e2.md`, § 8.1), sans compte.
 * Adresse : `/folie-event/public/events`.
 *
 * Rien de personnel, ni numéro `EV-…`, ni société, ni version. Une soirée
 * inconnue, en brouillon, archivée ou pas encore ouverte répond 404, sans dire
 * laquelle des quatre. Le débit est celui de l'API.
 */
@Controller("public/events")
@Public()
export class PublicEventsController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  list(): Promise<readonly FolieEventPublicEventSummaryView[]> {
    return this.queries.execute<ListPublicEventsQuery, readonly FolieEventPublicEventSummaryView[]>(
      new ListPublicEventsQuery(),
    );
  }

  @Get(":slug")
  one(@Param("slug") slug: string): Promise<FolieEventPublicEventView> {
    return this.queries.execute<GetPublicEventQuery, FolieEventPublicEventView>(
      new GetPublicEventQuery(slug),
    );
  }

  /** `no-store` : un nombre de places ne se garde nulle part, il change à chaque inscription. */
  @Get(":slug/availability")
  @Header("Cache-Control", "no-store")
  availability(@Param("slug") slug: string): Promise<FolieEventPublicAvailabilityView> {
    return this.queries.execute<GetPublicAvailabilityQuery, FolieEventPublicAvailabilityView>(
      new GetPublicAvailabilityQuery(slug),
    );
  }
}
