import { addDays } from "@lfd/contracts";

import { finishedWeeks, isoWeekOf, mondayOf, weekLabel, weeksAcross } from "../iso-week.js";
import { yearBefore } from "../shift-year.js";

describe("Les semaines ISO", () => {
  it.each([
    ["2026-12-28", "2026-12-28"],
    ["2027-01-03", "2026-12-28"],
    ["2027-01-04", "2027-01-04"],
    // La nuit du changement d'heure : un dimanche est un jour comme un autre.
    ["2026-03-29", "2026-03-23"],
    ["2026-10-25", "2026-10-19"],
  ])("le lundi du %s est le %s", (day, monday) => {
    expect(mondayOf(day)).toBe(monday);
  });

  it.each([
    ["2026-12-28", "2026-W53"],
    ["2027-01-04", "2027-W01"],
    ["2024-12-30", "2025-W01"],
    ["2021-01-04", "2021-W01"],
    ["2020-12-28", "2020-W53"],
    ["2025-12-29", "2026-W01"],
  ])("la semaine du %s est %s", (monday, label) => {
    expect(weekLabel(monday)).toBe(label);
  });

  it("les semaines finies s'arrêtent avant la semaine en cours, lundi compris", () => {
    expect(finishedWeeks("2027-01-04", 2)).toEqual(["2026-12-21", "2026-12-28"]);
    expect(finishedWeeks("2027-01-03", 2)).toEqual(["2026-12-14", "2026-12-21"]);
  });

  it("cinquante-trois semaines finies passent par tous les numéros, quel que soit le jour", () => {
    for (let shift = 0; shift < 800; shift += 1) {
      const weeks = finishedWeeks(addDays("2026-01-01", shift), 53).map(
        (monday) => isoWeekOf(monday).week,
      );
      const numbers = new Set(weeks);
      expect(Array.from({ length: 52 }, (_, index) => index + 1).every((n) => numbers.has(n))).toBe(
        true,
      );
    }
  });

  it("traverse une période, bornes comprises ; à l'envers, rien", () => {
    expect(weeksAcross("2026-12-30", "2027-01-04")).toEqual(["2026-12-28", "2027-01-04"]);
    expect(weeksAcross("2026-12-30", "2026-12-30")).toEqual(["2026-12-28"]);
    expect(weeksAcross("2027-01-05", "2027-01-04")).toEqual([]);
  });

  it("le même jour un an plus tôt ; le 29 février rend le 28", () => {
    expect(yearBefore("2027-03-01")).toBe("2026-03-01");
    expect(yearBefore("2028-02-29")).toBe("2027-02-28");
    expect(yearBefore("2029-02-28")).toBe("2028-02-28");
  });
});
