import type { PlanSnapshot, PlanTable } from "../domain/entities/seating-plan.js";
import type { SeatAssignment } from "../domain/entities/seat-book.js";
import { sameLayout } from "../../shared/domain/table-layout.js";

export interface PartyBooking {
  readonly partyId: string;
  readonly bookingRef: string;
}

/** Ce qui sépare le plan en base du plan à enregistrer : on n'écrit que cela. */
export interface PlanDifferences {
  readonly vacated: readonly SeatAssignment[];
  readonly seated: readonly SeatAssignment[];
  readonly removedTables: readonly PlanTable[];
  readonly changedTables: readonly PlanTable[];
  readonly addedTables: readonly PlanTable[];
  readonly leftParties: readonly PartyBooking[];
  readonly joinedParties: readonly PartyBooking[];
  readonly removedParties: readonly PartyRow[];
  readonly relockedParties: readonly PartyRow[];
  readonly addedParties: readonly PartyRow[];
}

interface PartyRow {
  readonly id: string;
  readonly locked: boolean;
}

export function planDifferences(before: PlanSnapshot, after: PlanSnapshot): PlanDifferences {
  const seatKey = (seat: SeatAssignment) =>
    JSON.stringify([seat.guestRef, seat.tableId, seat.seatNumber]);
  const joinKey = (joined: PartyBooking) => JSON.stringify([joined.bookingRef, joined.partyId]);
  const id = (row: { readonly id: string }) => row.id;
  const tablesBefore = new Map(before.tables.map((table) => [table.id, table]));
  const partiesBefore = new Map(before.parties.map((party) => [party.id, party]));
  return {
    vacated: missingFrom(after.assignments, before.assignments, seatKey),
    seated: missingFrom(before.assignments, after.assignments, seatKey),
    removedTables: missingFrom(after.tables, before.tables, id),
    addedTables: missingFrom(before.tables, after.tables, id),
    changedTables: after.tables.filter((table) => {
      const old = tablesBefore.get(table.id);
      return old !== undefined && !sameLayout(old, table);
    }),
    leftParties: missingFrom(partyBookings(after), partyBookings(before), joinKey),
    joinedParties: missingFrom(partyBookings(before), partyBookings(after), joinKey),
    removedParties: missingFrom(after.parties, before.parties, id),
    addedParties: missingFrom(before.parties, after.parties, id),
    relockedParties: after.parties.filter((party) => {
      const old = partiesBefore.get(party.id);
      return old !== undefined && old.locked !== party.locked;
    }),
  };
}

function partyBookings({ parties }: PlanSnapshot): readonly PartyBooking[] {
  return parties.flatMap(({ id, bookingRefs }) =>
    bookingRefs.map((bookingRef) => ({ partyId: id, bookingRef })),
  );
}

/** Les éléments de `rows` que `reference` n'a pas. */
function missingFrom<T>(
  reference: readonly T[],
  rows: readonly T[],
  key: (row: T) => string,
): readonly T[] {
  const known = new Set(reference.map(key));
  return rows.filter((row) => !known.has(key(row)));
}
