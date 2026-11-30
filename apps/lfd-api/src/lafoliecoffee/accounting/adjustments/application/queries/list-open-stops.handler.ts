import { instantToLocal, type OpenStopsView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { OpenStopsReader } from "../../../../../delivery/channels/commerce/index.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { ListOpenStopsQuery } from "./list-open-stops.query.js";

/**
 * **« Arrêts ouverts »**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) — la lecture que la livraison publie, sous le droit des
 * rattrapages : les arrêts de commande sans sort des tournées RENTRÉES, et
 * ceux des tournées parties d'un jour antérieur à aujourd'hui (heure de
 * Paris) jamais rentrées. Comptés et paginés par la livraison.
 *
 * Elle n'écrit rien.
 */
@QueryHandler(ListOpenStopsQuery)
export class ListOpenStopsHandler implements IQueryHandler<ListOpenStopsQuery, OpenStopsView> {
  constructor(
    private readonly stops: OpenStopsReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: ListOpenStopsQuery): Promise<OpenStopsView> {
    const today = instantToLocal(this.clock.now()).day;
    const { stops, total } = await this.stops.page(
      today,
      { offset: (query.page - 1) * query.pageSize, limit: query.pageSize },
      query.search,
    );
    return {
      before: today,
      stops: stops.map((stop) => ({
        stopId: stop.stopId,
        roundId: stop.roundId,
        vehicleName: stop.vehicleName,
        passage: stop.passage,
        serviceDay: stop.serviceDay,
        departedAt: stop.departedAt.toISOString(),
        returnedAt: stop.returnedAt?.toISOString() ?? null,
        orderId: stop.orderId,
        orderNumber: stop.reference,
        customerLabel: stop.customerLabel,
        address: stop.address,
        orderState: stop.orderState,
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
}
