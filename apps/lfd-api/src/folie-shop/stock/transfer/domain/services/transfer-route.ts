import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { StockLocationNotActiveError } from "../../../location/domain/errors/location-errors.js";
import {
  HostedRouteError,
  SameTransferEndsError,
  TransitAsTransferEndError,
} from "../errors/transfer-errors.js";

/**
 * Le trajet d'un transfert (`plan-stock.md`, § 5.1, § 5.7) : deux
 * emplacements en service et distincts, jamais le transit. Entre un entrepôt
 * et l'en-ligne qu'il héberge, rien ne voyage : c'est une allocation.
 */
export function assertRoute(origin: StockLocation, destination: StockLocation): void {
  for (const end of [origin, destination]) {
    if (end.kind === "transit") {
      throw new TransitAsTransferEndError(end.name);
    }
    if (end.status !== "active") {
      throw new StockLocationNotActiveError(end.name);
    }
  }
  if (origin.id === destination.id) {
    throw new SameTransferEndsError(origin.name);
  }
  if (destination.kind === "online" && destination.isHostedBy(origin)) {
    throw new HostedRouteError(origin.name, destination.name, "allouez");
  }
  if (origin.kind === "online" && origin.isHostedBy(destination)) {
    throw new HostedRouteError(destination.name, origin.name, "désallouez");
  }
}
