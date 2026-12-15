import type { StockLocation } from "../domain/entities/stock-location.js";
import {
  StockLocationNameTakenError,
  StockLocationNotFoundError,
} from "../domain/errors/location-errors.js";
import type { LocationNameHolders } from "../domain/ports/location-name-holders.js";
import type { StockLocationRepository } from "../domain/ports/stock-location.repository.js";

/** L'emplacement, ou 404. */
export async function requireLocation(
  locations: StockLocationRepository,
  id: string,
): Promise<StockLocation> {
  const location = await locations.load(id);
  if (location === null) {
    throw new StockLocationNotFoundError(id);
  }
  return location;
}

/**
 * Deux emplacements en service du même nom ne se distinguent plus à l'écran.
 *
 * @throws {StockLocationNameTakenError}
 */
export async function assertNameFree(
  names: LocationNameHolders,
  location: StockLocation,
): Promise<void> {
  if (await names.nameTaken(location.name, location.id)) {
    throw new StockLocationNameTakenError(location.name);
  }
}
