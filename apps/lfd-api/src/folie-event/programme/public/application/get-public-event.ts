import type { FolieEventPublicEventView } from "@lfd/folie-event-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { PublishedEvents } from "../../channels/index.js";
import { PublicEventNotFoundError } from "../domain/public-errors.js";
import { publicEventView } from "./public-views.js";

export class GetPublicEventQuery {
  constructor(readonly slug: string) {}
}

/** La page d'une soirée, par son adresse ou une ancienne ; elle dit la courante. */
@QueryHandler(GetPublicEventQuery)
export class GetPublicEventHandler implements IQueryHandler<
  GetPublicEventQuery,
  FolieEventPublicEventView
> {
  constructor(
    private readonly published: PublishedEvents,
    private readonly clock: Clock,
  ) {}

  /** @throws {PublicEventNotFoundError} inconnue, ou pas visible du public. */
  async execute(query: GetPublicEventQuery): Promise<FolieEventPublicEventView> {
    const event = await this.published.bySlug(query.slug, this.clock.now());
    if (event === null) {
      throw new PublicEventNotFoundError();
    }
    return publicEventView(event);
  }
}
