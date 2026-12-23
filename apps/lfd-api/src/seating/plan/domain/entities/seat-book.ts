import {
  ClosedSeatError,
  NotEnoughSeatsError,
  SeatTakenError,
  TableOccupiedError,
  UnknownSeatError,
} from "../errors/plan-errors.js";
import type { TableSections } from "../../../shared/domain/table-layout.js";
import type { FillableTable, SeatPosition } from "../services/fill-tables.js";

export interface SeatAssignment extends SeatPosition {
  readonly guestRef: string;
}

/** Une table, pour qui s'y assoit. */
export interface SeatedTable {
  readonly id: string;
  readonly number: number;
  readonly seats: number;
  readonly sections: TableSections;
  readonly closedSeats: readonly number[];
}

/** Comment un refus nomme un convive. */
export type GuestLabel = (guestRef: string) => string;

/** **Qui est assis où.** Une personne par chaise, une chaise par personne. */
export class SeatBook {
  private readonly byGuest: Map<string, SeatPosition>;

  constructor(assignments: readonly SeatAssignment[]) {
    this.byGuest = new Map(
      assignments.map(({ guestRef, tableId, seatNumber }) => [guestRef, { tableId, seatNumber }]),
    );
  }

  get all(): readonly SeatAssignment[] {
    return [...this.byGuest].map(([guestRef, position]) => ({ guestRef, ...position }));
  }

  /** `null` : pas encore placé. */
  of(guestRef: string): SeatPosition | null {
    return this.byGuest.get(guestRef) ?? null;
  }

  seat(guestRef: string, position: SeatPosition): void {
    this.byGuest.set(guestRef, position);
  }

  /** `false` : il n'avait pas de place. */
  release(guestRef: string): boolean {
    return this.byGuest.delete(guestRef);
  }

  /** Libère les places de ceux qui ne sont plus là. */
  retain(isHere: (guestRef: string) => boolean): void {
    for (const guestRef of [...this.byGuest.keys()]) {
      if (!isHere(guestRef)) {
        this.byGuest.delete(guestRef);
      }
    }
  }

  /** La table telle que la voient ceux qui bougent : leurs propres places y sont libres. */
  fillable(
    { id, seats, sections, closedSeats }: SeatedTable,
    moving: ReadonlySet<string>,
  ): FillableTable {
    const others = this.at(id).filter(({ guestRef }) => !moving.has(guestRef));
    return {
      id,
      seats,
      sections,
      closedSeats,
      taken: new Set(others.map(({ seatNumber }) => seatNumber)),
    };
  }

  /** @throws {NotEnoughSeatsError} la table est pleine. */
  firstFree(table: SeatedTable): number {
    const { taken } = this.fillable(table, new Set());
    for (let seat = 1; seat <= table.seats; seat += 1) {
      if (!taken.has(seat) && !table.closedSeats.includes(seat)) {
        return seat;
      }
    }
    throw new NotEnoughSeatsError(1, [table.number]);
  }

  /**
   * @throws {UnknownSeatError} cette table n'a pas cette place.
   * @throws {ClosedSeatError}
   * @throws {SeatTakenError}
   */
  assertFree(table: SeatedTable, seatNumber: number, label: GuestLabel): void {
    if (!Number.isSafeInteger(seatNumber) || seatNumber < 1 || seatNumber > table.seats) {
      throw new UnknownSeatError(table.number, table.seats);
    }
    if (table.closedSeats.includes(seatNumber)) {
      throw new ClosedSeatError(seatNumber, table.number);
    }
    const occupant = this.at(table.id).find((seated) => seated.seatNumber === seatNumber);
    if (occupant !== undefined) {
      throw new SeatTakenError(seatNumber, table.number, label(occupant.guestRef));
    }
  }

  /** @throws {TableOccupiedError} des convives sont assis au-delà des `kept` premières places. */
  assertEmptyBeyond(table: SeatedTable, kept: number, label: GuestLabel): void {
    const seated = this.at(table.id).filter(({ seatNumber }) => seatNumber > kept);
    if (seated.length > 0) {
      throw new TableOccupiedError(
        table.number,
        seated.map(({ guestRef }) => label(guestRef)),
      );
    }
  }

  /** @throws {TableOccupiedError} quelqu'un est assis sur une place à désactiver. */
  assertEmptyAt(table: SeatedTable, closing: readonly number[], label: GuestLabel): void {
    const seated = this.at(table.id).filter(({ seatNumber }) => closing.includes(seatNumber));
    if (seated.length > 0) {
      throw new TableOccupiedError(
        table.number,
        seated.map(({ guestRef }) => label(guestRef)),
      );
    }
  }

  private at(tableId: string): readonly SeatAssignment[] {
    return this.all
      .filter((seated) => seated.tableId === tableId)
      .sort((a, b) => a.seatNumber - b.seatNumber);
  }
}
