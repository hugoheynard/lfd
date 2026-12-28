import { ResaleRules, type ResaleSettings } from "../../../../programme/channels/index.js";
import { TakenSeats, type SeatsTaken } from "../../../channels/taken-seats.js";
import {
  openSession,
  Sessions,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { SeatStockLocks } from "../../../seats/domain/ports/seat-stock-locks.js";
import {
  ResaleListingReader,
  type SessionWithListings,
} from "../../domain/ports/resale-listing.reader.js";
import {
  ResaleListingRepository,
  type ListingsScope,
  type SessionListings,
} from "../../domain/ports/resale-listing.repository.js";
import { ResaleListing, type ResaleListingSnapshot } from "../../domain/resale-listing.js";
import { LiveListings } from "../live-listings.js";

export const PAID_RESALE: ResaleSettings = {
  price: "paid",
  opens: "sold_out",
  closesMinutesBefore: 120,
  feeCents: 0,
};

/** Les annonces en mémoire : une seule vivante par billet, comme l'unicité partielle. */
export class Listings extends ResaleListingRepository {
  readonly rows = new Map<string, ResaleListingSnapshot>();
  /** Les annonces qu'un acheteur tient, et jusqu'à quand. */
  readonly held = new Map<string, Date>();
  constructor(private readonly log: string[] = []) {
    super();
  }
  add(listing: ResaleListing): Promise<boolean> {
    const row = listing.snapshot();
    const taken = this.listed().some(({ ticketId }) => ticketId === row.ticketId);
    if (!taken) {
      this.rows.set(row.id, row);
    }
    return Promise.resolve(!taken);
  }
  listedForUpdate(ticketIds: readonly string[]): Promise<readonly ResaleListing[]> {
    const found = this.listed().filter(({ ticketId }) => ticketIds.includes(ticketId));
    if (found.length > 0) {
      this.log.push("annonce verrouillée");
    }
    return Promise.resolve(found.map((row) => ResaleListing.restore(row)));
  }
  loadForUpdate(listingIds: readonly string[]): Promise<readonly ResaleListing[]> {
    const found = [...this.rows.values()].filter(({ id }) => listingIds.includes(id));
    return Promise.resolve(found.map((row) => ResaleListing.restore(row)));
  }
  takeFree(listingIds: readonly string[], count: number): Promise<readonly ResaleListing[]> {
    const free = this.listed().filter(({ id }) => listingIds.includes(id) && !this.held.has(id));
    return Promise.resolve(free.slice(0, count).map((row) => ResaleListing.restore(row)));
  }
  heldUntil(listingIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    return Promise.resolve(new Map([...this.held].filter(([id]) => listingIds.includes(id))));
  }
  listedOfSession({ sessionId }: SessionListings): Promise<readonly ResaleListing[]> {
    const found = this.listed().filter((row) => row.sessionId === sessionId);
    return Promise.resolve(found.map((row) => ResaleListing.restore(row)));
  }
  save(listing: ResaleListing): Promise<void> {
    this.rows.set(listing.id, listing.snapshot());
    return Promise.resolve();
  }
  closeAll({ eventId, sessionId }: ListingsScope, at: Date): Promise<number> {
    const found = this.listed().filter(
      (row) => row.eventId === eventId && (sessionId === null || row.sessionId === sessionId),
    );
    for (const row of found) {
      this.rows.set(row.id, { ...row, state: "closed", settledAt: at });
    }
    return Promise.resolve(found.length);
  }
  states(): readonly string[] {
    return [...this.rows.values()].map(({ state }) => state);
  }
  listed(): readonly ResaleListingSnapshot[] {
    return [...this.rows.values()].filter(({ state }) => state === "listed");
  }
}

export class ListingsRead extends ResaleListingReader {
  constructor(private readonly listings: Listings) {
    super();
  }
  listedOf(ticketIds: readonly string[]): Promise<ReadonlyMap<string, ResaleListingSnapshot>> {
    const rows = this.listings.listed().filter(({ ticketId }) => ticketIds.includes(ticketId));
    return Promise.resolve(new Map(rows.map((row) => [row.ticketId, row])));
  }
  soldOf(ticketIds: readonly string[]): Promise<ReadonlyMap<string, ResaleListingSnapshot>> {
    const rows = [...this.listings.rows.values()].filter(
      ({ ticketId, state }) => state === "sold" && ticketIds.includes(ticketId),
    );
    return Promise.resolve(new Map(rows.map((row) => [row.ticketId, row])));
  }
  freeOf(): Promise<readonly ResaleListingSnapshot[]> {
    return Promise.resolve(this.listings.listed().filter(({ id }) => !this.listings.held.has(id)));
  }
  byId(listingId: string): Promise<ResaleListingSnapshot | null> {
    return Promise.resolve(this.listings.rows.get(listingId) ?? null);
  }
  sessionsWithListings(): Promise<readonly SessionWithListings[]> {
    const rows = this.listings.listed();
    return Promise.resolve([...new Map(rows.map((row) => [row.sessionId, row])).values()]);
  }
}

export class StockLocks extends SeatStockLocks {
  constructor(private readonly log: string[]) {
    super();
  }
  lock(): Promise<void> {
    this.log.push("jauge verrouillée");
    return Promise.resolve();
  }
}

/** Ce que l'équipe permet, réglable par test. */
export class Resale extends ResaleRules {
  constructor(public settings: ResaleSettings | null = null) {
    super();
  }
  of(): Promise<ResaleSettings | null> {
    return Promise.resolve(this.settings);
  }
}

/** Le rang atteint par l'échelle du tarif `t1`. */
export class Ranks extends TakenSeats {
  constructor(private readonly reached = 0) {
    super();
  }
  of(): Promise<SeatsTaken> {
    return Promise.resolve({
      bySession: new Map(),
      byTicketType: new Map(),
      rankByTicketType: new Map([["t1", this.reached]]),
    });
  }
}

/** Les annonces d'un billet vues par les autres gestes ; aucune tant qu'un test n'en pose pas. */
export function liveListings(listings = new Listings()): LiveListings {
  return new LiveListings(listings, new Sessions([], openSession()));
}
