import { table } from "../../../shared/domain/__tests__/tables.fixture.js";
import {
  booking,
  seated,
  snapshot,
  SPACE,
} from "../../../plan/domain/entities/__tests__/plan.fixture.js";
import { SeatingPlan } from "../../../plan/domain/entities/seating-plan.js";
import {
  answered,
  EVENING,
  HAZELNUT,
  MILK,
  MILK_ENTRY,
} from "../../domain/__tests__/service.fixture.js";
import { BookingCelebration } from "../../domain/entities/booking-celebration.js";
import type { GuestAllergies } from "../../domain/entities/guest-allergies.js";
import { serviceSheetView } from "../service-sheet-view.js";

/** `a1` à la 8, `a2` à la 7 ; `b1` sans place. */
const PLAN = SeatingPlan.rehydrate(
  snapshot({ servesMeal: true, assignments: seated({ a1: "t8#2", a2: "t7#1" }) }),
  [booking("a", 2), booking("b", 1)],
);

function celebration(
  bookingRef: string,
  guestRef: string | null,
  personRev = 0,
): BookingCelebration {
  return BookingCelebration.rehydrate({
    subject: EVENING,
    bookingRef,
    kind: "birthday",
    note: "",
    guestRef,
    personRev,
    surprise: true,
  });
}

function sheet(
  allergies: readonly GuestAllergies[] | null,
  celebrations: readonly BookingCelebration[] = [],
  readAt = new Date(),
) {
  return serviceSheetView({ label: "Soirée", plan: PLAN, celebrations, allergies }, readAt);
}

describe("la fiche de service", () => {
  it("range chacun à sa table ; les autres attendent une place", () => {
    const { tables, unseated } = sheet([]);
    expect(tables.map(({ number, guests }) => [number, guests.map(({ ref }) => ref)])).toEqual([
      [7, ["a2"]],
      [8, ["a1"]],
      [9, []],
    ]);
    expect(unseated).toMatchObject([{ ref: "b1", bookingName: "Famille b", seatNumber: null }]);
  });

  it("nomme l'espace de chaque table, seulement quand il y en a plusieurs", () => {
    const plan = SeatingPlan.rehydrate(snapshot(), []);
    const names = () =>
      serviceSheetView(
        { label: "Soirée", plan, celebrations: [], allergies: null },
        new Date(),
      ).tables.map(({ number, spaceName }) => [number, spaceName]);
    expect(names()[0]).toEqual([7, null]);
    plan.addSpace({ ...SPACE, name: "La Fruitière", roomId: "r2", xCm: 1_000, yCm: 0 }, [
      { id: "n1", ...table({ number: 20 }) },
    ]);
    expect(names()).toContainEqual([7, "Grande salle"]);
    expect(names()).toContainEqual([20, "La Fruitière"]);
  });

  it("« sans réponse » n'est jamais « aucune », et la réponse d'un autre ne se montre pas", () => {
    const view = sheet([
      answered("a1", { answer: "none", choices: [] }),
      answered("a2", { choices: [HAZELNUT] }, 7),
    ]);
    expect(view.tables[1]?.guests[0]?.allergies?.answer).toBe("none");
    expect(view.tables[0]?.guests[0]?.allergies).toEqual({
      answer: "unanswered",
      choices: [],
      note: "",
      answeredAt: null,
    });
    expect(view).toMatchObject({ unansweredCount: 2, totals: [] });
  });

  it("compte un convive une fois par libellé, le plus fréquent d'abord", () => {
    const { totals } = sheet([
      answered("a1", { choices: [HAZELNUT, MILK, MILK_ENTRY] }),
      answered("b1", { choices: [MILK] }),
    ]);
    expect(totals).toEqual([
      { label: "Lait", guestCount: 2 },
      { label: "Noisettes", guestCount: 1 },
    ]);
  });

  /** Une précision sans allergène coché n'était dans aucun total : la cuisine pouvait la manquer. */
  it("compte à part, en dernier, ceux qui ont écrit une précision", () => {
    const { totals } = sheet([
      answered("a1", { choices: [], note: "le céleri cru" }),
      answered("a2", { choices: [MILK], note: "traces tolérées" }),
    ]);
    expect(totals).toEqual([
      { label: "Lait", guestCount: 1 },
      { label: "Précision écrite, à lire", guestCount: 2 },
    ]);
  });

  it("sans le droit, le champ est absent, et la fiche ne compte rien", () => {
    const view = sheet(null);
    const guests = [...view.tables.flatMap((table) => table.guests), ...view.unseated];
    expect(guests).toHaveLength(3);
    expect(guests.some((guest) => "allergies" in guest)).toBe(false);
    expect(view).toMatchObject({ allergiesVisible: false, totals: [], unansweredCount: null });
  });

  it("l'empreinte ignore l'heure de lecture, et change avec ce qui est montré", () => {
    const later = new Date(Date.now() + 60_000);
    expect(sheet([], [], later).fingerprint).toBe(sheet([]).fingerprint);
    expect(sheet([answered("a1")]).fingerprint).not.toBe(sheet([]).fingerprint);
    expect(sheet(null, [celebration("a", null)]).fingerprint).not.toBe(sheet(null).fingerprint);
  });

  it("une célébration paraît une fois : à la table du fêté, sinon la première de sa réservation", () => {
    const where = (one: BookingCelebration) => {
      const { tables, unseatedCelebrations } = sheet(null, [one]);
      const seatedAt = tables.filter(({ celebrations }) => celebrations.length > 0);
      return [seatedAt.map(({ number }) => number), unseatedCelebrations.length];
    };
    expect(where(celebration("a", "a1"))).toEqual([[8], 0]);
    expect(where(celebration("a", null))).toEqual([[7], 0]);
    expect(where(celebration("b", "b1"))).toEqual([[], 1]);
    expect(where(celebration("morte", null))).toEqual([[], 0]);
  });

  it("le fêté mort ou remplacé, la célébration reste, sans personne", () => {
    const [shown] = sheet(null, [celebration("a", "gone")]).tables[0]?.celebrations ?? [];
    expect(shown).toMatchObject({ bookingRef: "a", guestRef: null, guestName: null });
    const [other] = sheet(null, [celebration("a", "a1", 7)]).tables[0]?.celebrations ?? [];
    expect(other).toMatchObject({ bookingRef: "a", guestRef: null });
  });
});
