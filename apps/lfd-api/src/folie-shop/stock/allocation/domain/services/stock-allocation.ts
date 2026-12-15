import type { BinStock } from "../../../availability/domain/ports/bin-stock.reader.js";
import {
  takeFromBins,
  type BinHolding,
} from "../../../availability/domain/services/take-from-bins.js";
import { compareCodes } from "../../../ledger/domain/services/stock-posting.js";
import type { StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";
import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { NotAnOnlineLocationError } from "../errors/allocation-errors.js";

/** `allocate` : de l'entrepôt à l'en-ligne qu'il héberge ; `deallocate` : l'inverse. */
export const ALLOCATION_DIRECTIONS = ["allocate", "deallocate"] as const;
export type AllocationDirection = (typeof ALLOCATION_DIRECTIONS)[number];

/** Les deux emplacements d'une allocation, dans le sens du geste. */
export interface AllocationRoute {
  readonly from: string;
  readonly to: string;
}

/** Des pièces d'un SKU à une adresse : elles n'en bougent pas, elles changent de main. */
export interface AllocationLine {
  readonly binId: string;
  readonly sku: string;
  readonly quantity: number;
}

/** @throws {NotAnOnlineLocationError} l'emplacement n'est pas un en-ligne. */
export function allocationRoute(
  online: StockLocation,
  direction: AllocationDirection,
): AllocationRoute {
  if (online.kind !== "online" || online.hostedInId === null) {
    throw new NotAnOnlineLocationError(online.name);
  }
  return direction === "allocate"
    ? { from: online.hostedInId, to: online.id }
    : { from: online.id, to: online.hostedInId };
}

export function allocationPosting(
  route: AllocationRoute,
  lines: readonly AllocationLine[],
): readonly StockPostingLine[] {
  return lines.map(({ binId, sku, quantity }) => ({
    kind: "move",
    reason: "allocate",
    itemRef: sku,
    quantity,
    from: { locationId: route.from, binId },
    to: { locationId: route.to, binId },
  }));
}

/**
 * **De quelles adresses** (`plan-stock.md`, § 5.1) : une allocation prend
 * d'abord là où l'en-ligne a déjà des pièces de ce SKU, puis dans l'ordre des
 * adresses ; une désallocation rend dans l'ordre inverse. Une proposition :
 * l'équipe peut en choisir une autre.
 *
 * @param stock les pièces de ce SKU, à l'entrepôt et à l'en-ligne.
 */
export function proposedBins(
  onlineId: string,
  direction: AllocationDirection,
  stock: readonly BinStock[],
  quantity: number,
): readonly BinHolding[] {
  const shared = new Set(
    stock.filter((level) => level.locationId === onlineId).map((level) => level.binId),
  );
  const rank = (level: BinStock): number => (shared.has(level.binId) ? 0 : 1);
  const ordered = stock
    .filter((level) => (level.locationId === onlineId) === (direction === "deallocate"))
    .sort((a, b) => rank(a) - rank(b) || compareCodes(a.binCode, b.binCode));
  if (direction === "deallocate") {
    ordered.reverse();
  }
  return takeFromBins(
    ordered.map(({ binId, binCode, quantity: held }) => ({ binId, binCode, quantity: held })),
    quantity,
  );
}
