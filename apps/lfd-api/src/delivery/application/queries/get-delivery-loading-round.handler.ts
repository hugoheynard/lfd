import type { DeliveryLoadingRoundView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { DeliveryOrdersReader, LooseLoadOrdersReader } from "../../channels/commerce/index.js";
import { DeliveryRoundNotFoundError } from "../../domain/errors/delivery-round-errors.js";
import { DeliveryLoadingReader } from "../../domain/ports/delivery-loading.reader.js";
import { binContextOf } from "../bin-context.js";
import { loadingRoundView } from "../delivery-loading-view.js";
import { GetDeliveryLoadingRoundQuery } from "./get-delivery-loading-round.query.js";
import { orderStopsOf } from "../../domain/entities/delivery-round-state.js";

/**
 * **Le chargement d'une tournée** (L4-C2) : chaque arrêt vivant, ses bacs, et
 * son état — non étiqueté, partiel, chargé (L4-C17) ; une commande sur stock
 * part en vrac, chargée sans bac. Une lecture.
 *
 * @throws {DeliveryRoundNotFoundError}
 */
@QueryHandler(GetDeliveryLoadingRoundQuery)
export class GetDeliveryLoadingRoundHandler implements IQueryHandler<
  GetDeliveryLoadingRoundQuery,
  DeliveryLoadingRoundView
> {
  constructor(
    private readonly loading: DeliveryLoadingReader,
    private readonly orders: DeliveryOrdersReader,
    private readonly loose: LooseLoadOrdersReader,
  ) {}

  async execute(query: GetDeliveryLoadingRoundQuery): Promise<DeliveryLoadingRoundView> {
    const round = await this.loading.round(query.roundId);
    if (round === null) {
      throw new DeliveryRoundNotFoundError(query.roundId);
    }
    const orderIds = orderStopsOf(round.stops).map((stop) => stop.orderId);
    const [context, loose] = await Promise.all([
      binContextOf(
        this.loading,
        this.orders,
        round.stops.flatMap((stop) => stop.bins),
        orderIds,
      ),
      this.loose.looseAmong(orderIds),
    ]);
    return loadingRoundView(round, context, loose);
  }
}
