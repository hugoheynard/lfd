import type { FolieEventTeaserSaleView } from "@lfd/folie-event-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { TakenSeats } from "../../../ticketing/channels/index.js";
import { PublishedEvents } from "../../channels/index.js";
import { teaserSaleView } from "./public-views.js";

export class ListPublicSalesQuery {}

/**
 * La vente des soirées de l'accueil, à l'instant. **Une lecture des soirées et
 * une des places prises**, quel que soit leur nombre : une lecture par carte
 * coûterait autant d'appels que l'accueil a de billets.
 */
@QueryHandler(ListPublicSalesQuery)
export class ListPublicSalesHandler implements IQueryHandler<
  ListPublicSalesQuery,
  readonly FolieEventTeaserSaleView[]
> {
  constructor(
    private readonly published: PublishedEvents,
    private readonly taken: TakenSeats,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<readonly FolieEventTeaserSaleView[]> {
    const at = this.clock.now();
    const events = await this.published.upcoming(at);
    if (events.length === 0) {
      return [];
    }
    const taken = await this.taken.of(
      events.map(({ id }) => id),
      [...new Set(events.map(({ legalEntityId }) => legalEntityId))],
    );
    return events.map((event) => teaserSaleView(event, taken, at));
  }
}
