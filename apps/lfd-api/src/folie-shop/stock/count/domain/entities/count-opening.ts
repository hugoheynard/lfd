import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { StockLocationNotActiveError } from "../../../location/domain/errors/location-errors.js";
import type { ShelfBook } from "../../../shelf/domain/shelf-book.js";
import { OnlineCountError, TransitCountError } from "../errors/count-errors.js";
import { checkedScope, openingLines } from "./count-lines.js";
import type { CountScope, CountSnapshot } from "./count-state.js";

/** Ce qu'il faut pour ouvrir un inventaire. */
export interface CountOpening {
  readonly id: string;
  readonly reference: string;
  readonly location: StockLocation;
  /** Le nom de l'entrepôt hôte, pour renvoyer un en-ligne chez lui. */
  readonly hostName: string | null;
  readonly scope: CountScope;
  readonly book: ShelfBook;
  readonly by: string;
  readonly at: Date;
}

/** Un inventaire ouvert : ses lignes, et l'attendu figé pour l'écran. */
export function openedCount(input: CountOpening): CountSnapshot {
  const { location } = input;
  if (location.kind === "online") {
    throw new OnlineCountError(location.name, input.hostName ?? location.name);
  }
  if (location.kind === "transit") {
    throw new TransitCountError(location.name);
  }
  if (location.status !== "active") {
    throw new StockLocationNotActiveError(location.name);
  }
  const scope = checkedScope(input.scope, location);
  return {
    id: input.id,
    reference: input.reference,
    locationId: location.id,
    scope,
    status: "counting",
    openedAt: input.at,
    finishedAt: null,
    validatedAt: null,
    cancelledAt: null,
    approvedBy: null,
    sendBackReason: null,
    releasedHolders: [],
    lines: openingLines(scope, location, input.book),
    participants: [{ staffUserId: input.by, role: "opened" }],
    setAside: [],
  };
}
