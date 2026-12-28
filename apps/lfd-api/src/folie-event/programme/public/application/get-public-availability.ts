import type { FolieEventLiveSaleView } from "@lfd/folie-event-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ResaleTicketsOnSale, TakenSeats } from "../../../ticketing/channels/index.js";
import { PublishedEvents } from "../../channels/index.js";
import { PublicEventNotFoundError } from "../domain/public-errors.js";
import { liveSaleView } from "./public-views.js";
import { mayOfferResales, resalesShown, resaleTypesOf } from "./resale-on-page.js";

export class GetPublicAvailabilityQuery {
  constructor(readonly slug: string) {}
}

/**
 * La vente d'une soirée à l'instant, lue à chaque appel : le prix, la capacité
 * et les quotas au programme, les places prises et le rang atteint à la
 * billetterie. Le prix et « en vente » se jugent à la même heure.
 */
@QueryHandler(GetPublicAvailabilityQuery)
export class GetPublicAvailabilityHandler implements IQueryHandler<
  GetPublicAvailabilityQuery,
  FolieEventLiveSaleView
> {
  constructor(
    private readonly published: PublishedEvents,
    private readonly taken: TakenSeats,
    private readonly resales: ResaleTicketsOnSale,
    private readonly clock: Clock,
  ) {}

  /** @throws {PublicEventNotFoundError} inconnue, ou pas visible du public. */
  async execute(query: GetPublicAvailabilityQuery): Promise<FolieEventLiveSaleView> {
    const at = this.clock.now();
    const event = await this.published.bySlug(query.slug, at);
    if (event === null) {
      throw new PublicEventNotFoundError();
    }
    const taken = await this.taken.of([event.id], [event.legalEntityId]);
    const resales = mayOfferResales(event, at)
      ? await this.resales.of(
          { eventId: event.id, legalEntityId: event.legalEntityId },
          resaleTypesOf(event, taken, at),
        )
      : [];
    return { ...liveSaleView(event, taken, at), resales: resalesShown(event, taken, resales, at) };
  }
}
