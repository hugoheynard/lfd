import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { StockLocation, type StockLocationSnapshot } from "../../domain/entities/stock-location.js";
import { LocationNameHolders } from "../../domain/ports/location-name-holders.js";
import { LocationOccupancy } from "../../domain/ports/location-occupancy.js";
import { LocationUniqueness } from "../../domain/ports/location-uniqueness.js";
import { StockLocationRepository } from "../../domain/ports/stock-location.repository.js";

/** Le dépôt des emplacements en mémoire : il rend une copie, comme la base. */
export class InMemoryStockLocations extends StockLocationRepository {
  readonly rows = new Map<string, StockLocationSnapshot>();
  saves = 0;

  load(id: string): Promise<StockLocation | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : StockLocation.rehydrate(row));
  }

  /** L'ordre dans lequel les emplacements ont été verrouillés. */
  readonly held: string[] = [];

  hold(id: string): Promise<StockLocation | null> {
    this.held.push(id);
    return this.load(id);
  }

  /** Les emplacements gardés en l'état, geste par geste. */
  readonly kept: (readonly string[])[] = [];

  async keep(ids: readonly string[]): Promise<ReadonlyMap<string, StockLocation>> {
    this.kept.push(ids);
    const hosts = ids.map((id) => this.rows.get(id)?.hostedInId ?? null);
    const found = new Map<string, StockLocation>();
    for (const id of [...hosts, ...ids]) {
      const location = id === null ? null : await this.load(id);
      if (location !== null) {
        found.set(location.id, location);
      }
    }
    return found;
  }

  save(location: StockLocation): Promise<void> {
    this.saves += 1;
    this.rows.set(location.id, location.toPersistence());
    return Promise.resolve();
  }

  seed(location: StockLocation): void {
    this.rows.set(location.id, location.toPersistence());
  }
}

/** Les unicités CALCULÉES sur les lignes du dépôt doublé, pas simulées. */
export class InMemoryLocationUniqueness extends LocationUniqueness {
  constructor(private readonly locations: InMemoryStockLocations) {
    super();
  }

  transitExists(): Promise<boolean> {
    return Promise.resolve([...this.locations.rows.values()].some((row) => row.kind === "transit"));
  }

  hasActiveOnline(hostId: string): Promise<boolean> {
    return Promise.resolve(
      [...this.locations.rows.values()].some(
        (row) => row.kind === "online" && row.status === "active" && row.hostedInId === hostId,
      ),
    );
  }
}

/** Le nom porté parmi les emplacements EN SERVICE du dépôt doublé, majuscules confondues. */
export class InMemoryLocationNames extends LocationNameHolders {
  constructor(private readonly locations: InMemoryStockLocations) {
    super();
  }

  nameTaken(name: string, exceptId: string): Promise<boolean> {
    return Promise.resolve(
      [...this.locations.rows.values()].some(
        (row) =>
          row.id !== exceptId &&
          row.status === "active" &&
          row.name.toLowerCase() === name.toLowerCase(),
      ),
    );
  }
}

/** Le stock posé, réglé par le test ; les hébergés sont calculés sur le dépôt. */
export class SettableOccupancy extends LocationOccupancy {
  readonly stockedLocations = new Set<string>();
  readonly stockedBins = new Set<string>();
  readonly transfersTo = new Map<string, readonly string[]>();

  constructor(private readonly locations: InMemoryStockLocations) {
    super();
  }

  holdsStock(locationId: string): Promise<boolean> {
    return Promise.resolve(this.stockedLocations.has(locationId));
  }

  binHoldsStock(binId: string): Promise<boolean> {
    return Promise.resolve(this.stockedBins.has(binId));
  }

  incomingTransfers(locationId: string): Promise<readonly string[]> {
    return Promise.resolve(this.transfersTo.get(locationId) ?? []);
  }

  readonly preorderedAt = new Map<string, readonly string[]>();

  preorderedSkus(locationId: string): Promise<readonly string[]> {
    return Promise.resolve(this.preorderedAt.get(locationId) ?? []);
  }

  activeHostedNames(locationId: string): Promise<readonly string[]> {
    return Promise.resolve(
      [...this.locations.rows.values()]
        .filter((row) => row.hostedInId === locationId && row.status === "active")
        .map((row) => row.name),
    );
  }
}

export function locationWorld() {
  const locations = new InMemoryStockLocations();
  return {
    locations,
    uniqueness: new InMemoryLocationUniqueness(locations),
    names: new InMemoryLocationNames(locations),
    journal: new RecordingJournal(),
    occupancy: new SettableOccupancy(locations),
    uow: new DirectUnitOfWork(),
    ids: new FixedIdGenerator("st"),
    intents: new OncePerIntent(new InMemoryGestureIntentLedger(), new FixedClock(new Date(0))),
  };
}

export function seededWarehouse(world: ReturnType<typeof locationWorld>, id = "w1"): StockLocation {
  const warehouse = StockLocation.openWarehouse({
    id,
    name: "Entrepôt de Lyon",
    binId: `${id}-gen`,
  });
  world.locations.seed(warehouse);
  return warehouse;
}
