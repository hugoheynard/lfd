import type { TableSections } from "../../../shared/domain/table-layout.js";
import { openSeats, pickOpenSeats } from "./adjacent-seats.js";
import { pickSectionSeats } from "./table-sections.js";

export interface SeatPosition {
  readonly tableId: string;
  readonly seatNumber: number;
}

export interface FillableTable {
  readonly id: string;
  readonly seats: number;
  readonly taken: ReadonlySet<number>;
  readonly sections: TableSections;
  readonly closedSeats: readonly number[];
}

/** Combien de places manquent pour asseoir `count` personnes ; 0 : elles tiennent. */
export function missingSeats(count: number, tables: readonly FillableTable[]): number {
  const free = tables.reduce(
    (total, { seats, taken, closedSeats }) =>
      total + seats - new Set([...taken, ...closedSeats]).size,
    0,
  );
  return Math.max(0, count - free);
}

/**
 * Assoit ces convives, dans leur ordre, sur ces tables remplies dans le leur.
 * À appeler quand {@link missingSeats} rend 0 : tous ont alors une place.
 */
export function fillTables(
  guestRefs: readonly string[],
  tables: readonly FillableTable[],
): ReadonlyMap<string, SeatPosition> {
  const placed = new Map<string, SeatPosition>();
  for (const { id, seats, taken, sections, closedSeats } of tables) {
    const waiting = guestRefs.slice(placed.size);
    const picked =
      sections.length === 0
        ? pickOpenSeats(openSeats(seats, closedSeats), taken, waiting.length)
        : pickSectionSeats(sections, new Set([...taken, ...closedSeats]), waiting.length);
    picked.forEach((seatNumber, index) => {
      const guest = waiting[index];
      if (guest !== undefined) {
        placed.set(guest, { tableId: id, seatNumber });
      }
    });
  }
  return placed;
}
