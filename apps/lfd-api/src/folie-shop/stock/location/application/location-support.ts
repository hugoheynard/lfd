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
 * L'emplacement **verrouillé**, ou 404. Tout geste qui l'enregistre le charge
 * ainsi, dans sa transaction : l'écriture reprend l'agrégat entier, et un statut
 * lu avant un archivage le remettrait en service.
 *
 * Un geste qui ne fait que le citer passe à côté : ce verrou laisse passer les
 * clés étrangères. Celui qui y pose ou y promet des pièces l'attend
 * ({@link keepLocations}).
 */
export async function holdLocation(
  locations: StockLocationRepository,
  id: string,
): Promise<StockLocation> {
  const location = await locations.hold(id);
  if (location === null) {
    throw new StockLocationNotFoundError(id);
  }
  return location;
}

/**
 * Les emplacements où un geste pose ou promet des pièces, et leurs entrepôts
 * hôtes, gardés en l'état jusqu'à la fin de sa transaction, ou 404 : lus sans
 * cela, l'un d'eux pourrait s'archiver avant que les pièces y soient.
 */
export async function keepLocations(
  locations: StockLocationRepository,
  ids: readonly string[],
): Promise<ReadonlyMap<string, StockLocation>> {
  const kept = await locations.keep(ids);
  for (const id of ids) {
    keptAt(kept, id);
  }
  return kept;
}

/** L'un de ces emplacements gardés, ou 404. */
export function keptAt(kept: ReadonlyMap<string, StockLocation>, id: string): StockLocation {
  const location = kept.get(id);
  if (location === undefined) {
    throw new StockLocationNotFoundError(id);
  }
  return location;
}

/**
 * L'emplacement et l'entrepôt qui l'héberge, verrouillés dans un ordre fixe :
 * l'hôte d'abord. Archiver un entrepôt et rouvrir chez lui se rangent ainsi l'un
 * derrière l'autre, et le second lit ce que le premier a écrit.
 */
export async function holdWithHost(
  locations: StockLocationRepository,
  id: string,
): Promise<{ readonly location: StockLocation; readonly host: StockLocation | null }> {
  // L'hôte d'un emplacement ne change jamais : il se lit avant tout verrou.
  const { hostedInId } = await requireLocation(locations, id);
  const host = hostedInId === null ? null : await holdLocation(locations, hostedInId);
  return { location: await holdLocation(locations, id), host };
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
