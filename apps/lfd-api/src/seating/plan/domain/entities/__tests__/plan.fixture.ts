import type { SeatingBooking } from "../../../../channels/subjects/index.js";
import { FLOOR, table } from "../../../../shared/domain/__tests__/tables.fixture.js";
import type { PlanSnapshot } from "../seating-plan.js";

export const SUBJECT = { type: "session", id: "s1" };
export const DINNER = "dinner";
export const ENTRY = "entry";

/** Une réservation `ref` de `count` convives à table : `ref1`, `ref2`… */
export function booking(ref: string, count: number, categoryId = DINNER): SeatingBooking {
  return {
    ref,
    name: `Famille ${ref}`,
    guests: Array.from({ length: count }, (_, index) => ({
      ref: `${ref}${String(index + 1)}`,
      name: index === 0 ? `Convive ${ref}` : null,
      categoryId,
      personRev: 0,
    })),
  };
}

/** Un espace vide de 10 m sur 10 m. */
export const SPACE = {
  name: "Grande salle",
  roomId: "r1",
  setupId: "dinner",
  ...FLOOR,
  doors: [],
  partitions: [],
  blocks: [],
};

/** Deux tables de 4 et une de 8, personne d'assis. */
export function snapshot(over: Partial<PlanSnapshot> = {}): PlanSnapshot {
  return {
    subject: SUBJECT,
    spaces: [{ number: 1, xCm: 0, yCm: 0, ...SPACE }],
    seatedCategoryIds: [DINNER],
    servesMeal: false,
    guestDeadlineHours: 48,
    tables: [
      { id: "t7", ...table({ number: 7, seats: 4 }) },
      { id: "t8", ...table({ number: 8, seats: 4 }) },
      { id: "t9", ...table({ number: 9, seats: 8 }) },
    ],
    assignments: [],
    parties: [],
    version: 5,
    ...over,
  };
}

/** Des convives assis, écrits `"a1": "t7#3"`. */
export function seated(seats: Readonly<Record<string, string>>): PlanSnapshot["assignments"] {
  return Object.entries(seats).map(([guestRef, where]) => {
    const [tableId = "", seat = ""] = where.split("#");
    return { guestRef, tableId, seatNumber: Number(seat) };
  });
}
