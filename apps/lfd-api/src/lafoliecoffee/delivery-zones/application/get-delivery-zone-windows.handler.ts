import type { DeliveryZoneWindowsView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { DeliveryZoneNotFoundError } from "../domain/delivery-zone-errors.js";
import { DeliveryZoneWindowsReader } from "../domain/ports/delivery-zone-windows.reader.js";
import { GetDeliveryZoneWindowsQuery } from "./get-delivery-zone-windows.query.js";

/**
 * Sert la grille d'une zone. Lecture pure. Une zone inconnue est un 404, et non
 * une grille vide : une grille vide est l'état normal d'une zone `commercial`.
 */
@QueryHandler(GetDeliveryZoneWindowsQuery)
export class GetDeliveryZoneWindowsHandler implements IQueryHandler<
  GetDeliveryZoneWindowsQuery,
  DeliveryZoneWindowsView
> {
  constructor(private readonly windows: DeliveryZoneWindowsReader) {}

  /** @throws {DeliveryZoneNotFoundError} la zone n'existe pas. */
  async execute(query: GetDeliveryZoneWindowsQuery): Promise<DeliveryZoneWindowsView> {
    const view = await this.windows.read(query.zoneId);
    if (view === null) {
      throw new DeliveryZoneNotFoundError(query.zoneId);
    }
    return view;
  }
}
