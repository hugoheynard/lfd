import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { StockLocationNotFoundError } from "../../../location/domain/errors/location-errors.js";
import { InvalidStockMoveError } from "../errors/ledger-errors.js";
import type { MoveReason } from "../movement-reasons.js";
import type { MoveLine, StockPlace, StockPostingLine } from "../stock-posting-line.js";

/** Les emplacements d'une écriture, par identifiant, hôtes des en-lignes compris. */
export type PostingLocations = ReadonlyMap<string, StockLocation>;

interface MoveEnds {
  readonly from: StockLocation;
  readonly to: StockLocation;
  readonly line: MoveLine;
}

/**
 * **Ce que chaque déplacement relie** (`plan-stock.md`, § 5.1–5.2, § 5.7) :
 * une table, une raison par entrée. Le rangement reste dans l'emplacement ;
 * l'allocation passe une pièce d'un entrepôt à l'en-ligne qu'il héberge, ou
 * l'inverse, sans bouger de l'étagère ; un transfert part au transit, ou en
 * revient.
 */
const MOVE_RULES: Readonly<
  Record<MoveReason, { readonly holds: (ends: MoveEnds) => boolean; readonly why: string }>
> = {
  bin_move: {
    holds: ({ from, to, line }) => from.id === to.id && line.from.binId !== line.to.binId,
    why: "range une pièce d'une adresse à une autre du même emplacement.",
  },
  allocate: {
    holds: ({ from, to, line }) =>
      line.from.binId === line.to.binId && (to.isHostedBy(from) || from.isHostedBy(to)),
    why: "passe une pièce d'un entrepôt à l'en-ligne qu'il héberge, ou l'inverse, sur la même adresse.",
  },
  transfer_out: {
    holds: ({ from, to }) => to.kind === "transit" && from.kind !== "transit",
    why: "part d'un emplacement vers le transit.",
  },
  transfer_in: {
    holds: ({ from, to }) => from.kind === "transit" && to.kind !== "transit",
    why: "arrive du transit à un emplacement.",
  },
};

/**
 * Refuse une ligne qui pose une pièce là où elle ne peut pas être : un
 * emplacement archivé, une adresse qui n'est pas la sienne (ou celle de son
 * entrepôt hôte, pour l'en-ligne), un déplacement qui ne relie pas ce que sa
 * raison relie. Une revalorisation ne pose rien : son entrepôt peut avoir été
 * archivé depuis la réception, l'adresse doit seulement être la sienne.
 */
export function assertPlacements(
  lines: readonly StockPostingLine[],
  locations: PostingLocations,
): void {
  for (const line of lines) {
    if (line.kind === "revaluation") {
      locationAt(locations, line.place.locationId).assertOwns(line.place.binId);
      continue;
    }
    for (const place of placesOf(line)) {
      const location = locationAt(locations, place.locationId);
      const host =
        location.hostedInId === null ? null : (locations.get(location.hostedInId) ?? null);
      location.assertHolds(place.binId, host);
    }
    if (line.kind === "move") {
      const ends = {
        from: locationAt(locations, line.from.locationId),
        to: locationAt(locations, line.to.locationId),
        line,
      };
      const rule = MOVE_RULES[line.reason];
      if (!rule.holds(ends)) {
        throw new InvalidStockMoveError(line.reason, rule.why);
      }
    }
  }
}

/** Les lieux qu'une ligne touche. */
export function placesOf(line: StockPostingLine): readonly StockPlace[] {
  return line.kind === "move" ? [line.from, line.to] : [line.place];
}

function locationAt(locations: PostingLocations, id: string): StockLocation {
  const location = locations.get(id);
  if (location === undefined) {
    throw new StockLocationNotFoundError(id);
  }
  return location;
}
