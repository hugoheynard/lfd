import type { DeliveryLoadingDayView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { LooseLoadOrdersReader } from "../../channels/commerce/index.js";
import { orderStopsOf } from "../../domain/entities/delivery-round-state.js";
import { DeliveryLoadingReader } from "../../domain/ports/delivery-loading.reader.js";
import { loadingDayView, ordersCitedBy } from "../delivery-loading-view.js";
import { GetDeliveryLoadingDayQuery } from "./get-delivery-loading-day.query.js";

/**
 * Les tournées d'un jour vues du dépôt — de quoi choisir le véhicule à
 * charger, sous le seul droit du chargement ; un arrêt en vrac sans bac y
 * compte chargé. Une lecture.
 */
@QueryHandler(GetDeliveryLoadingDayQuery)
export class GetDeliveryLoadingDayHandler implements IQueryHandler<
  GetDeliveryLoadingDayQuery,
  DeliveryLoadingDayView
> {
  constructor(
    private readonly loading: DeliveryLoadingReader,
    private readonly loose: LooseLoadOrdersReader,
  ) {}

  async execute(query: GetDeliveryLoadingDayQuery): Promise<DeliveryLoadingDayView> {
    const rounds = await this.loading.roundsOn(query.day);
    const bins = rounds.flatMap((round) => round.stops.flatMap((stop) => stop.bins));
    const orderIds = rounds.flatMap((round) =>
      orderStopsOf(round.stops).map((stop) => stop.orderId),
    );
    const [places, loose] = await Promise.all([
      this.loading.placesOf(ordersCitedBy(bins)),
      this.loose.looseAmong(orderIds),
    ]);
    return loadingDayView(query.day, rounds, places, loose);
  }
}
