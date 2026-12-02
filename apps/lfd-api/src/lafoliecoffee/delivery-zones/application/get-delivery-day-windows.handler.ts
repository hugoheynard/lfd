import type { DeliveryDayWindowsView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DeliveryZoneOfPostalCodeReader } from "../../orders/domain/ports/delivery-zone-of-postal-code.reader.js";
import { ZoneWindowsReader } from "../../orders/domain/ports/zone-windows.reader.js";
import { GetDeliveryDayWindowsQuery } from "./get-delivery-day-windows.query.js";

/**
 * Sert les fenêtres d'un code postal livré un jour donné par les deux lectures
 * mêmes que la passation : la zone du code postal (`DeliveryZoneOfPostalCodeReader`,
 * la règle des frais) puis ses fenêtres du jour (`ZoneWindowsReader`, le
 * découpage `windowsOf`). Aucune seconde arithmétique : ce que la boutique
 * propose est exactement ce que la passation accepte.
 *
 * Lecture pure, qui ne lit jamais l'appelant : la réponse est la même pour
 * tous ceux qui la demandent.
 */
@QueryHandler(GetDeliveryDayWindowsQuery)
export class GetDeliveryDayWindowsHandler implements IQueryHandler<
  GetDeliveryDayWindowsQuery,
  DeliveryDayWindowsView
> {
  constructor(
    private readonly zoneOf: DeliveryZoneOfPostalCodeReader,
    private readonly windows: ZoneWindowsReader,
  ) {}

  async execute(query: GetDeliveryDayWindowsQuery): Promise<DeliveryDayWindowsView> {
    const zoneId = await this.zoneOf.zoneIdOf(query.postalCode);
    if (zoneId === null) {
      return { zoneId: null, source: "commercial" };
    }
    const zone = await this.windows.forZone(zoneId, query.day);
    return zone.source === "commercial"
      ? { zoneId, source: "commercial" }
      : { zoneId, source: "generated", slots: zone.slots, deadlines: zone.deadlines };
  }
}
