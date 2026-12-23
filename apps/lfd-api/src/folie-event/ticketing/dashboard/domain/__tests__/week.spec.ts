import { localToInstant } from "@lfd/contracts";

import { comparedPeriods, weekOf } from "../week.js";

/** Les dates sont le sujet : elles ne se comparent qu'entre elles, jamais à l'horloge. */
const at = (day: string, time: string): Date => {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new RangeError(`${day} ${time}`);
  }
  return instant;
};
const HOUR_MS = 3_600_000;

describe("la semaine de la première page", () => {
  it.each(["2027-01-04", "2027-01-06", "2027-01-10"])("%s est dans la semaine du 4", (day) => {
    expect(weekOf(day)).toEqual({
      startsOn: "2027-01-04",
      from: at("2027-01-04", "00:00"),
      to: at("2027-01-11", "00:00"),
    });
  });

  it("dure 167 heures quand on passe à l'heure d'été", () => {
    const { from, to } = weekOf("2027-03-28");
    expect((to.getTime() - from.getTime()) / HOUR_MS).toBe(167);
  });
});

describe("à quoi elle se compare", () => {
  const week = weekOf("2027-01-06");

  it("en cours : à celle d'avant, arrêtée à la même heure", () => {
    expect(comparedPeriods(week, at("2027-01-06", "12:30"))).toEqual({
      current: { from: week.from, to: at("2027-01-06", "12:30") },
      previous: { from: at("2026-12-28", "00:00"), to: at("2026-12-30", "12:30") },
      sameHour: true,
    });
  });

  it("finie : sept jours pleins à sept jours pleins", () => {
    expect(comparedPeriods(week, at("2027-01-20", "12:30"))).toEqual({
      current: { from: week.from, to: week.to },
      previous: { from: at("2026-12-28", "00:00"), to: week.from },
      sameHour: false,
    });
  });

  it("à venir : à rien", () => {
    expect(comparedPeriods(week, at("2027-01-03", "23:59"))).toBeNull();
  });

  it("garde l'heure affichée à Paris d'un côté et de l'autre d'un changement d'heure", () => {
    const compared = comparedPeriods(weekOf("2027-03-31"), at("2027-03-31", "12:00"));
    expect(compared?.previous.to).toEqual(at("2027-03-24", "12:00"));
  });
});
