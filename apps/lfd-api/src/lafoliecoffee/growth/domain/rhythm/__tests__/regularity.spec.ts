import { addDays } from "@lfd/contracts";

import { regularityOf } from "../regularity.js";

/** Un lundi. */
const MONDAY = "2030-01-07";
/** Huit semaines pleines : du lundi au dimanche. */
const UNTIL = addDays(MONDAY, 55);
const week = (index: number, weekday: number): string => addDays(MONDAY, index * 7 + weekday - 1);
const weeks = [0, 1, 2, 3, 4, 5, 6, 7];

describe("regularityOf", () => {
  it("vaut 100 pour un client qui tient ses deux jours chaque semaine", () => {
    const days = weeks.flatMap((index) => [week(index, 2), week(index, 5)]);
    // Observé depuis son premier mardi.
    expect(regularityOf(days, UNTIL)).toEqual({ score: 100, habitDays: [2, 5] });
  });

  it("vaut 50 pour un mardi sur deux", () => {
    const days = [0, 2, 4, 6].map((index) => week(index, 2));
    expect(regularityOf(days, UNTIL)).toEqual({ score: 50, habitDays: [2] });
  });

  it("baisse pour une commande hors habitude", () => {
    const days = [...weeks.map((index) => week(index, 2)), week(3, 4)];
    // 8 tenus sur 8 attendus, plus une commande un jeudi.
    expect(regularityOf(days, UNTIL)).toEqual({ score: 89, habitDays: [2] });
  });

  it("baisse pour un client régulier qui s'est arrêté", () => {
    const days = [0, 1, 2, 3].map((index) => week(index, 2));
    expect(regularityOf(days, UNTIL)?.score).toBe(50);
  });

  it("ne compte qu'une fois un jour à deux commandes", () => {
    const days = weeks.flatMap((index) => [week(index, 2), week(index, 2)]);
    expect(regularityOf(days, UNTIL)?.score).toBe(100);
  });

  it("ne juge pas un client observé depuis moins de quatre semaines", () => {
    const since = (first: number) => [first, 14, 7, 0].map((ago) => addDays(UNTIL, -ago));
    expect(regularityOf(since(26), UNTIL)).toBeNull();
    expect(regularityOf(since(27), UNTIL)).not.toBeNull();
    expect(regularityOf([], UNTIL)).toBeNull();
  });

  it("ne prête pas d'habitude à un client de trois commandes", () => {
    expect(
      regularityOf(
        [0, 1, 2].map((index) => week(index, 2)),
        UNTIL,
      ),
    ).toBeNull();
  });

  it("ne juge pas la journée en cours", () => {
    const days = weeks.map((index) => week(index, 2));
    expect(regularityOf([...days, addDays(UNTIL, 1)], UNTIL)?.score).toBe(100);
  });
});
