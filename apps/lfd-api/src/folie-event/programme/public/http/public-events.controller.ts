import type {
  FolieEventLiveSaleView,
  FolieEventPublicEventSummaryView,
  FolieEventPublicEventView,
} from "@lfd/folie-event-contracts";
import { Controller, Get, Header, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { SkipThrottle } from "@nestjs/throttler";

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

  /** L'accueil. Le Worker du site la lit pour tous, sans IP : hors du compteur, comme la page. */
  @Get()
  @SkipThrottle()
  list(): Promise<readonly FolieEventPublicEventSummaryView[]> {
    return this.queries.execute<ListPublicEventsQuery, readonly FolieEventPublicEventSummaryView[]>(
      new ListPublicEventsQuery(),
    );
  }

  /**
   * Sans le compteur de Nest : le Worker du site la lit pour tous ses
   * visiteurs, sans IP, et un seul compteur commun fermerait le site. Le
   * navigateur, lui, reste borné par IP au bord (`edge-guard.ts`).
   */
  @Get(":slug")
  @SkipThrottle()
  one(@Param("slug") slug: string): Promise<FolieEventPublicEventView> {
    return this.queries.execute<GetPublicEventQuery, FolieEventPublicEventView>(
      new GetPublicEventQuery(slug),
    );
  }

  /** `no-store` : prix et places ne se gardent nulle part, ils changent à chaque prise. */
  @Get(":slug/availability")
  @Header("Cache-Control", "no-store")
  availability(@Param("slug") slug: string): Promise<FolieEventLiveSaleView> {
    return this.queries.execute<GetPublicAvailabilityQuery, FolieEventLiveSaleView>(
      new GetPublicAvailabilityQuery(slug),
    );
  }
}
