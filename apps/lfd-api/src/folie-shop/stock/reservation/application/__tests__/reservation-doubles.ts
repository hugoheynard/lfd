import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  CallLog,
  InMemoryStockValues,
} from "../../../ledger/application/__tests__/ledger-doubles.js";
import type {
  StockPostingLine,
  StockPostingSource,
} from "../../../ledger/domain/stock-posting-line.js";
import { InMemoryStockLocations } from "../../../location/application/__tests__/location-doubles.js";
import { StockLocation } from "../../../location/domain/entities/stock-location.js";
import {
  StockReservation,
  type StockReservationHolder,
  type StockReservationSnapshot,
} from "../../domain/entities/stock-reservation.js";
import { DueStockReservations } from "../../domain/ports/due-stock-reservations.js";
import { StockPostings } from "../../domain/ports/stock-postings.js";
import {
  type AllocationKey,
  type ReservationAudience,
  StockReservationRepository,
} from "../../domain/ports/stock-reservation.repository.js";
import { byReservationLockOrder } from "../reservation-support.js";

export interface AllocationRow {
  onHand: number;
  reserved: number;
  webSafety: number;
}

function keyOf(key: AllocationKey): string {
  return `${key.locationId}|${key.itemRef}|${key.lotRef}`;
}

/**
 * Les réservations et le réservé en mémoire, avec la MÊME règle que
 * l'adaptateur : la pose ne passe que si le disponible (moins la sécurité
 * web, pour le web) suffit ; la fin ne passe que depuis `live`, et ne rend
 * le réservé qu'alors.
 */
export class InMemoryStockReservations extends StockReservationRepository {
  readonly rows = new Map<string, StockReservationSnapshot>();
  readonly allocations = new Map<string, AllocationRow>();
  /** Joué après la lecture des vivantes : un autre geste qui passe entre la lecture et l'écriture. */
  afterLiveOf: (() => void) | null = null;

  constructor(private readonly log: CallLog) {
    super();
  }

  stock(locationId: string, itemRef: string, onHand: number, webSafety = 0): void {
    this.allocations.set(keyOf({ locationId, itemRef, lotRef: "NONE" }), {
      onHand,
      reserved: 0,
      webSafety,
    });
  }

  reservedAt(locationId: string, itemRef: string): number {
    return this.allocations.get(keyOf({ locationId, itemRef, lotRef: "NONE" }))?.reserved ?? 0;
  }

  seed(reservation: StockReservation): void {
    this.rows.set(reservation.id, reservation.toPersistence());
    const allocation = this.allocations.get(keyOf(reservation));
    if (allocation !== undefined && reservation.state === "live") {
      allocation.reserved += reservation.quantity;
    }
  }

  liveOf(holder: StockReservationHolder): Promise<readonly StockReservation[]> {
    this.log.calls.push("reservations.liveOf");
    const live = this.all()
      .filter(
        (r) => r.state === "live" && r.holder.type === holder.type && r.holder.id === holder.id,
      )
      .sort(byReservationLockOrder);
    this.afterLiveOf?.();
    return Promise.resolve(live);
  }

  dueAt(key: AllocationKey, now: Date): Promise<readonly StockReservation[]> {
    this.log.calls.push(`reservations.dueAt:${key.itemRef}`);
    return Promise.resolve(
      this.all().filter((r) => r.state === "live" && keyOf(r) === keyOf(key) && r.isDue(now)),
    );
  }

  load(id: string): Promise<StockReservation | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : StockReservation.rehydrate(row));
  }

  place(reservation: StockReservation, audience: ReservationAudience): Promise<number | null> {
    this.log.calls.push(`reservations.place:${reservation.itemRef}`);
    const allocation = this.allocations.get(keyOf(reservation));
    const free =
      allocation === undefined
        ? 0
        : allocation.onHand - allocation.reserved - (audience === "web" ? allocation.webSafety : 0);
    if (allocation === undefined || free < reservation.quantity) {
      return Promise.resolve(free);
    }
    allocation.reserved += reservation.quantity;
    this.rows.set(reservation.id, reservation.toPersistence());
    return Promise.resolve(null);
  }

  settle(reservation: StockReservation): Promise<boolean> {
    this.log.calls.push(`reservations.settle:${reservation.itemRef}:${reservation.state}`);
    const row = this.rows.get(reservation.id);
    if (row === undefined || row.state !== "live") {
      return Promise.resolve(false);
    }
    this.rows.set(reservation.id, reservation.toPersistence());
    const allocation = this.allocations.get(keyOf(reservation));
    if (allocation !== undefined) {
      allocation.reserved -= reservation.quantity;
    }
    return Promise.resolve(true);
  }

  /** Simule une transition gagnée par un autre geste entre la lecture et l'écriture. */
  endBehindTheScenes(id: string, state: "released" | "expired" | "consumed"): void {
    const row = this.rows.get(id);
    if (row !== undefined) {
      this.rows.set(id, { ...row, state, endedAt: row.placedAt });
    }
  }

  private all(): StockReservation[] {
    return [...this.rows.values()].map((row) => StockReservation.rehydrate(row));
  }
}

export class InMemoryDueStockReservations extends DueStockReservations {
  constructor(private readonly reservations: InMemoryStockReservations) {
    super();
  }

  list(now: Date, limit: number): Promise<readonly string[]> {
    return Promise.resolve(
      [...this.reservations.rows.values()]
        .filter((row) => row.state === "live" && row.expiresAt !== null && row.expiresAt <= now)
        .map((row) => row.id)
        .slice(0, limit),
    );
  }
}

export class RecordingStockPostings extends StockPostings {
  readonly posted: { source: StockPostingSource; lines: readonly StockPostingLine[] }[] = [];

  constructor(private readonly log: CallLog) {
    super();
  }

  post(source: StockPostingSource, lines: readonly StockPostingLine[]): Promise<void> {
    this.log.calls.push("postings.post");
    this.posted.push({ source, lines });
    return Promise.resolve();
  }
}

export function reservationWorld() {
  const log = new CallLog();
  const locations = new InMemoryStockLocations();
  const warehouse = StockLocation.openWarehouse({
    id: "w",
    name: "Entrepôt de Lyon",
    binId: "w-gen",
  });
  locations.seed(warehouse);
  locations.seed(StockLocation.openOnline({ id: "o", name: "En ligne", host: warehouse }));
  const reservations = new InMemoryStockReservations(log);
  return {
    log,
    locations,
    reservations,
    due: new InMemoryDueStockReservations(reservations),
    values: new InMemoryStockValues(log),
    postings: new RecordingStockPostings(log),
    uow: new DirectUnitOfWork(),
    ids: new FixedIdGenerator("rs"),
    clock: new FixedClock(new Date(0)),
  };
}
