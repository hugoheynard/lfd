import type { AdminDeliveryZoneListView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DeliveryZoneTermsReader } from "../domain/ports/delivery-zone-terms.reader.js";
import { DeliveryZoneWindowSourcesReader } from "../domain/ports/delivery-zone-window-sources.reader.js";
import { ListAdminDeliveryZonesQuery } from "./list-admin-delivery-zones.query.js";

/** La source d'une zone que la lecture des sources n'a pas vue (créée entre les deux lectures). */
const DEFAULT_WINDOW_SOURCE = "commercial";

/**
 * Sert au back-office les zones, leurs remplacements par audience et la source
 * de leurs fenêtres de livraison. Lecture pure.
 */
@QueryHandler(ListAdminDeliveryZonesQuery)
export class ListAdminDeliveryZonesHandler implements IQueryHandler<
  ListAdminDeliveryZonesQuery,
  readonly AdminDeliveryZoneListView[]
> {
  constructor(
    private readonly zones: DeliveryZoneTermsReader,
    private readonly sources: DeliveryZoneWindowSourcesReader,
  ) {}

  async execute(): Promise<readonly AdminDeliveryZoneListView[]> {
    const [zones, sources] = await Promise.all([this.zones.list(), this.sources.all()]);
    return zones.map((zone) => ({
      ...zone,
      windowSource: sources.get(zone.id) ?? DEFAULT_WINDOW_SOURCE,
    }));
  }
}
