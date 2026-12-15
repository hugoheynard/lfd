import type { StockLocation } from "../domain/entities/stock-location.js";
import { StockLocationNotFoundError } from "../domain/errors/location-errors.js";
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
