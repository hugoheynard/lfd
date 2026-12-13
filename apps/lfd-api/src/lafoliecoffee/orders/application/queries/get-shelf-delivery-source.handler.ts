import type { ShelfDeliverySourceView } from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DepartureSiteReader } from "../../../../delivery/channels/commerce/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SiteDaySettingsReader } from "../../domain/ports/site-day-settings.reader.js";
import { GetShelfDeliverySourceQuery } from "./get-shelf-delivery-source.query.js";

/**
 * **La vitrine d'une livraison sur stock, nommée** : le point de départ des
 * tournées, lu par le MÊME port que `ShelfCircuit` quand la passation le fige
 * en `shelf_site_id` — l'écran borne donc le catalogue au reste du point que
 * la commande prendra.
 *
 * Le nom vient des réglages du site (`SiteDaySettingsReader`, qui résout
 * aussi un site archivé) : le commerce ne lit aucune table de la livraison.
 * Un site que les réglages ne résolvent pas rend `point: null`, comme
 * l'absence de départ — jamais un nom inventé.
 */
@QueryHandler(GetShelfDeliverySourceQuery)
export class GetShelfDeliverySourceHandler implements IQueryHandler<
  GetShelfDeliverySourceQuery,
  ShelfDeliverySourceView
> {
  constructor(
    private readonly departure: DepartureSiteReader,
    private readonly sites: SiteDaySettingsReader,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<ShelfDeliverySourceView> {
    const siteId = await this.departure.currentSiteId();
    if (siteId === null) {
      return { point: null };
    }
    const today = instantToLocal(this.clock.now()).day;
    const settings = (await this.sites.forDay(today, [siteId])).get(siteId);
    return settings === undefined
      ? { point: null }
      : { point: { pickupAddressId: siteId, label: settings.label } };
  }
}
