import type { EventArticleView } from "@lfd/backoffice-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ListEventArticlesQuery } from "../application/queries/list-event-articles.query.js";

/**
 * **Les produits du catalogue, pour les lignes d'un événement** — sous le droit
 * `events` : qui prépare un événement n'a pas toujours celui du catalogue.
 */
@Controller("admin/event-articles")
@AdminSurface("events")
export class AdminEventArticlesController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Les produits du catalogue qu'une ligne d'événement peut nommer, sans prix")
  list(): Promise<readonly EventArticleView[]> {
    return this.queries.execute<ListEventArticlesQuery, readonly EventArticleView[]>(
      new ListEventArticlesQuery(),
    );
  }
}
