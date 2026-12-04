import type { OrderedDay } from "../../ports/order-rhythm.reader.js";
import { regularAbsenteesOf, rhythmWindow } from "../regular-absentees.js";

const RULE = { minDaysPerWeek: 2, weeks: 2 };

function days(companyId: string, name: string, list: readonly string[]): OrderedDay[] {
  return list.map((day) => ({ companyId, reference: `C-${companyId}`, name, day }));
}

describe("regularAbsenteesOf", () => {
  const history = [
    ...days("a", "Alpha", ["2030-01-01", "2030-01-03", "2030-01-08", "2030-01-10", "2030-01-12"]),
    ...days("b", "Bravo", ["2030-01-02", "2030-01-09", "2030-01-11", "2030-01-13"]),
    ...days("c", "Charlie", ["2030-01-05"]),
  ];

  it("ne retient que les réguliers sans commande pour le jour, les plus réguliers d'abord", () => {
    const result = regularAbsenteesOf(history, new Set(), RULE);

    expect(result.regularCount).toBe(2);
    expect(
      result.absentees.map((a) => [a.name, a.orderedDays, a.daysPerWeek, a.lastServiceDay]),
    ).toEqual([
      ["Alpha", 5, 2.5, "2030-01-12"],
      ["Bravo", 4, 2, "2030-01-13"],
    ]);
  });

  it("sort de la liste un régulier qui a déjà commandé", () => {
    const result = regularAbsenteesOf(history, new Set(["a"]), RULE);

    expect(result.regularCount).toBe(2);
    expect(result.absentees.map((a) => a.companyId)).toEqual(["b"]);
  });

  it("compte un jour une seule fois, même avec plusieurs commandes", () => {
    const twice = [...days("d", "Delta", ["2030-01-01", "2030-01-01", "2030-01-02"])];

    expect(
      regularAbsenteesOf(twice, new Set(), { minDaysPerWeek: 2, weeks: 1 }).absentees[0]
        ?.orderedDays,
    ).toBe(2);
  });
});

describe("rhythmWindow", () => {
  it("couvre les semaines qui finissent la veille du jour visé", () => {
    expect(rhythmWindow("2030-01-15", 2)).toEqual({ from: "2030-01-01", to: "2030-01-14" });
  });
});
