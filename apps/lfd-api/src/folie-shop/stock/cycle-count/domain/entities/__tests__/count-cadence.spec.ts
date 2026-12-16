import { InvalidCountCadenceError } from "../../errors/cycle-count-errors.js";
import { CountCadence } from "../count-cadence.js";

describe("CountCadence", () => {
  it("un, trois et douze mois tant que personne ne règle", () => {
    const cadence = CountCadence.standard();
    expect([cadence.monthsFor("A"), cadence.monthsFor("B"), cadence.monthsFor("C")]).toEqual([
      1, 3, 12,
    ]);
  });

  it.each([
    [0, 3, 12],
    [1.5, 3, 12],
    [4, 3, 12],
    [1, 13, 12],
    [1, 3, 25],
  ])("refuse %d, %d et %d mois", (aMonths, bMonths, cMonths) => {
    expect(() => CountCadence.standard().change({ aMonths, bMonths, cMonths })).toThrow(
      InvalidCountCadenceError,
    );
  });

  it("dit si quelque chose a changé", () => {
    const cadence = CountCadence.standard();
    expect(cadence.change({ aMonths: 1, bMonths: 3, cMonths: 12 })).toBe(false);
    expect(cadence.change({ aMonths: 2, bMonths: 2, cMonths: 24 })).toBe(true);
    expect(cadence.monthsFor("C")).toBe(24);
  });
});
