import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { TakenSeats } from "../../../ticketing/channels/index.js";
import { PublishedEvents } from "../../channels/index.js";
import { PublicEventNotFoundError } from "../domain/public-errors.js";
import type { FolieEventPublicAvailabilityView } from "./public-event.views.js";
import { availabilityView } from "./public-views.js";

export class GetPublicAvailabilityQuery {
  constructor(readonly slug: string) {}
}

/**
 * Les places qui restent sur la page d'une soirée, lues à chaque appel : la
 * capacité et les quotas au programme, les places prises à la billetterie.
 */
@QueryHandler(GetPublicAvailabilityQuery)
export class GetPublicAvailabilityHandler implements IQueryHandler<
  GetPublicAvailabilityQuery,
  FolieEventPublicAvailabilityView
> {
  constructor(
    private readonly published: PublishedEvents,
    private readonly taken: TakenSeats,
    private readonly clock: Clock,
  ) {}

  /** @throws {PublicEventNotFoundError} inconnue, ou pas visible du public. */
  async execute(query: GetPublicAvailabilityQuery): Promise<FolieEventPublicAvailabilityView> {
    const event = await this.published.bySlug(query.slug, this.clock.now());
    if (event === null) {
      throw new PublicEventNotFoundError();
    }
    const taken = await this.taken.of([event.id], [event.legalEntityId]);
    return availabilityView(event, taken);
  }
}
