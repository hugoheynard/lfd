import { instantToLocal, localToInstant } from "@lfd/contracts";

import { beforeStart } from "../before-start.js";
import { plannedDays, type DayMark } from "../recurring-calendar.js";

// Un calcul pur sur l'année : les dates sont le sujet, jamais comparées à l'horloge.
const SEASON = { startsOn: "2026-12-03", endsOn: "2027-04-29", everyWeeks: 1 };
const mark = (day: string, over: Partial<DayMark> = {}): DayMark => ({
  day,
  added: false,
  skipped: false,
  themeId: null,
  ...over,
});
const themes = (marks: readonly DayMark[], everyWeeks = 1) =>
  plannedDays({ ...SEASON, endsOn: "2027-01-07", everyWeeks }, ["A", "B", "C"], marks).map(
    ({ day, themeId }) => `${day.slice(5)} ${String(themeId)}`,
  );

describe("Le calendrier d'un rendez-vous", () => {
  it("tous les jeudis de décembre à avril, bornes comprises, malgré le changement d'heure", () => {
    const days = plannedDays(SEASON, [], []);
    expect(days).toHaveLength(22);
    expect(days[0]?.day).toBe("2026-12-03");
    expect(days.at(-1)?.day).toBe("2027-04-29");
    expect(new Set(days.map(({ day }) => new Date(day).getUTCDay()))).toEqual(new Set([4]));
  });

  it("la rotation compte les semaines : sauter un jeudi ne décale pas les suivants", () => {
    const rotation = ["12-03 A", "12-10 B", "12-17 C", "12-24 A", "12-31 B", "01-07 C"];
    expect(themes([])).toEqual(rotation);
    expect(themes([mark("2026-12-10", { skipped: true })])).toEqual(rotation);
    expect(themes([], 2)).toEqual(["12-03 A", "12-17 B", "12-31 C"]);
  });

  it("un jour ajouté prend le thème de sa semaine, un thème choisi passe devant", () => {
    const marks = [
      mark("2026-12-12", { added: true }),
      mark("2026-12-17", { themeId: "Z" }),
      mark("2026-12-20", { added: true, themeId: "Y" }),
    ];
    expect(themes(marks).slice(0, 5)).toEqual([
      "12-03 A",
      "12-10 B",
      "12-12 B",
      "12-17 Z",
      "12-20 Y",
    ]);
    const days = plannedDays(SEASON, ["A"], marks);
    expect(days.find(({ day }) => day === "2026-12-12")).toMatchObject({
      added: true,
      themeImposed: false,
    });
  });

  it("une seule date, et sans thème", () => {
    expect(plannedDays({ ...SEASON, endsOn: SEASON.startsOn }, [], [])).toEqual([
      { day: SEASON.startsOn, added: false, skipped: false, themeId: null, themeImposed: false },
    ]);
  });
});

describe("Tant de minutes avant le début", () => {
  const start = (day: string, time: string) => {
    const instant = localToInstant(day, time);
    if (instant === null) {
      throw new Error("heure inexistante dans la fixture");
    }
    return instant;
  };
  const WEEK = 7 * 24 * 60;

  it("trois semaines avant 22 h reste 22 h, même à travers le changement d'heure", () => {
    const spring = start("2027-04-01", "22:00");
    expect(instantToLocal(beforeStart(spring, 3 * WEEK))).toEqual({
      day: "2027-03-11",
      time: "22:00",
    });
    expect(instantToLocal(beforeStart(spring, WEEK + 90))).toEqual({
      day: "2027-03-25",
      time: "20:30",
    });
  });

  it("après le début, les minutes sont négatives ; une heure qui manque se compte en durée", () => {
    const night = start("2027-04-04", "02:30");
    expect(instantToLocal(beforeStart(night, -30)).time).toBe("03:00");
    expect(beforeStart(night, WEEK).getTime()).toBe(night.getTime() - WEEK * 60_000);
  });
});
