import { compareCodes } from "../../../ledger/domain/services/stock-posting.js";
import {
  heldPieces,
  ReplenishmentLevels,
  type Shortfall,
} from "../entities/replenishment-levels.js";
import type { ShortShelf, WarehouseOffer } from "../ports/replenishment-needs.reader.js";

/** Un bout d'un trajet, nommé. */
export interface RouteEnd {
  readonly id: string;
  readonly name: string;
}

export interface ProposedLine {
  readonly sku: string;
  /** Ce qu'on propose d'envoyer. */
  readonly quantity: number;
  readonly minimum: number;
  readonly target: number;
  readonly available: number;
  readonly incoming: number;
  readonly drafted: number;
}

/**
 * Un trajet proposé. `transfer` : un brouillon de transfert ; `allocation` :
 * de l'entrepôt à l'en-ligne qu'il héberge, rien ne voyage (§ 5.1).
 */
export interface ProposedRoute {
  readonly kind: "transfer" | "allocation";
  readonly origin: RouteEnd;
  readonly destination: RouteEnd;
  readonly lines: readonly ProposedLine[];
}

/** Ce qu'aucun entrepôt ne peut remonter jusqu'à la cible. */
export interface UnmetNeed {
  readonly location: RouteEnd;
  readonly sku: string;
  readonly missing: number;
}

export interface ReplenishmentProposal {
  readonly routes: readonly ProposedRoute[];
  readonly unmet: readonly UnmetNeed[];
}

interface Need {
  readonly shelf: ShortShelf;
  readonly shortfall: Shortfall;
}

interface Served extends Need {
  readonly origin: WarehouseOffer | null;
  readonly quantity: number;
}

/**
 * **Qui envoie quoi, et d'où** (`plan-stock.md`, § 10.1), article par article.
 *
 * Un stock rare se partage dans un ordre fixe : le point de vente le plus
 * démuni d'abord, puis celui dont le minimum est le plus haut, puis par
 * identifiant. On sert d'abord **chacun jusqu'à son minimum**, et seulement
 * ensuite chacun jusqu'à sa cible : une boutique ne fait pas de réserve
 * pendant qu'une autre est vide.
 *
 * Une boutique est servie par l'entrepôt qui a le plus de pièces **à ce
 * moment du partage** ; l'en-ligne, par l'entrepôt qui l'héberge. Une pièce
 * proposée à l'un ne l'est plus à l'autre, et un besoin n'a qu'une origine.
 */
export function proposeReplenishment(
  short: readonly ShortShelf[],
  offers: readonly WarehouseOffer[],
): ReplenishmentProposal {
  const served = [...groupBy(needsOf(short), ({ shelf }) => shelf.sku)]
    .sort(([a], [b]) => compareCodes(a, b))
    .flatMap(([sku, needs]) =>
      share(
        needs,
        offers.filter((offer) => offer.sku === sku),
      ),
    );
  return { routes: routesOf(served), unmet: unmetOf(served) };
}

function needsOf(short: readonly ShortShelf[]): readonly Need[] {
  return short.flatMap((shelf) => {
    const shortfall = ReplenishmentLevels.of(shelf.sku, shelf).shortfall(shelf);
    return shortfall === null ? [] : [{ shelf, shortfall }];
  });
}

/** Le partage d'un article entre ceux qui en manquent. */
function share(needs: readonly Need[], offers: readonly WarehouseOffer[]): readonly Served[] {
  const left = new Map(offers.map((offer) => [offer.warehouseId, offer.pieces]));
  const take = (warehouseId: string, wanted: number): number => {
    const pieces = Math.min(wanted, left.get(warehouseId) ?? 0);
    left.set(warehouseId, (left.get(warehouseId) ?? 0) - pieces);
    return pieces;
  };
  const toMinimum = [...needs].sort(mostDeprived).map((need): Served => {
    const origin = originFor(need.shelf, offers, left);
    const { toMinimum: wanted } = need.shortfall;
    return { ...need, origin, quantity: origin === null ? 0 : take(origin.warehouseId, wanted) };
  });
  return toMinimum.map(({ origin, quantity, ...need }) => {
    const wanted = need.shortfall.toTarget - quantity;
    const more = origin === null ? 0 : take(origin.warehouseId, wanted);
    return { ...need, origin, quantity: quantity + more };
  });
}

function mostDeprived({ shelf: a }: Need, { shelf: b }: Need): number {
  return (
    heldPieces(a) - heldPieces(b) ||
    b.minimum - a.minimum ||
    compareCodes(a.locationId, b.locationId)
  );
}

function originFor(
  shelf: ShortShelf,
  offers: readonly WarehouseOffer[],
  left: ReadonlyMap<string, number>,
): WarehouseOffer | null {
  const pieces = (offer: WarehouseOffer): number => left.get(offer.warehouseId) ?? 0;
  const [best] = offers
    .filter((offer) => shelf.locationKind === "shop" || offer.warehouseId === shelf.hostId)
    .filter((offer) => pieces(offer) > 0)
    .sort((a, b) => pieces(b) - pieces(a) || compareCodes(a.warehouseId, b.warehouseId));
  return best ?? null;
}

function routesOf(served: readonly Served[]): readonly ProposedRoute[] {
  const sent = served.flatMap((one) =>
    one.origin === null || one.quantity === 0 ? [] : [{ ...one, origin: one.origin }],
  );
  const byRoute = groupBy(
    sent,
    ({ origin, shelf }) => `${origin.warehouseId}\u0000${shelf.locationId}`,
  );
  return [...byRoute.values()]
    .flatMap((lines): readonly ProposedRoute[] => {
      const [first] = lines;
      return first === undefined
        ? []
        : [
            {
              kind: first.shelf.locationKind === "online" ? "allocation" : "transfer",
              origin: { id: first.origin.warehouseId, name: first.origin.warehouseName },
              destination: { id: first.shelf.locationId, name: first.shelf.locationName },
              lines: lines.map(lineOf),
            },
          ];
    })
    .sort(
      (a, b) =>
        a.origin.name.localeCompare(b.origin.name, "fr") ||
        a.destination.name.localeCompare(b.destination.name, "fr") ||
        compareCodes(a.destination.id, b.destination.id),
    );
}

function lineOf({ shelf, quantity }: Served): ProposedLine {
  const { sku, minimum, target, available, incoming, drafted } = shelf;
  return { sku, quantity, minimum, target, available, incoming, drafted };
}

function unmetOf(served: readonly Served[]): readonly UnmetNeed[] {
  return served.flatMap(({ shelf, shortfall, quantity }) => {
    const missing = shortfall.toTarget - quantity;
    const location = { id: shelf.locationId, name: shelf.locationName };
    return missing === 0 ? [] : [{ location, sku: shelf.sku, missing }];
  });
}

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [item]);
    } else {
      group.push(item);
    }
  }
  return groups;
}
