import { instantToLocal, localToInstant } from "@lfd/contracts";

import { beforeStart } from "../before-start.js";
import { plannedDays, weekdayOf, type DayMark } from "../recurring-calendar.js";

// Un calcul pur sur l'année : les dates sont le sujet, jamais comparées à l'horloge.
const SEASON = { startsOn: "2026-12-03", endsOn: "2027-04-29", everyWeeks: 1 };
const slot = (rotation: readonly string[] = [], weekdays: readonly number[] = [4]) => ({
  id: "s1",
  weekdays,
  startTime: "18:00",
  durationMinutes: 60,
  doorsMinutesBefore: 0,
  capacity: 10,
  title: null,
  posterUrl: null,
  text: null,
  rotation,
});
const mark = (day: string, over: Partial<DayMark> = {}): DayMark => ({
  slotId: "s1",
  day,
  added: false,
  skipped: false,
  themeId: null,
  ...over,
});
const themes = (marks: readonly DayMark[], everyWeeks = 1) =>
  plannedDays({ ...SEASON, endsOn: "2027-01-07", everyWeeks }, [slot(["A", "B", "C"])], marks).map(
    ({ day, themeId }) => `${day.slice(5)} ${String(themeId)}`,
  );

describe("Le calendrier d'un rendez-vous", () => {
  it("tous les jeudis de décembre à avril, bornes comprises, malgré le changement d'heure", () => {
    const days = plannedDays(SEASON, [slot()], []);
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
    const days = plannedDays(SEASON, [slot(["A"])], marks);
    expect(days.find(({ day }) => day === "2026-12-12")).toMatchObject({
      added: true,
      themeImposed: false,
    });
  });

  it("une seule date, et sans thème", () => {
    expect(plannedDays({ ...SEASON, endsOn: SEASON.startsOn }, [slot()], [])).toEqual([
      {
        slotId: "s1",
        day: SEASON.startsOn,
        startTime: "18:00",
        added: false,
        skipped: false,
        themeId: null,
        themeImposed: false,
      },
    ]);
  });

  it("une semaine sur deux tient une semaine entière, même commencée un mercredi", () => {
    // La période s'ouvre le mercredi 2 : sa semaine va du lundi 30 au dimanche 6.
    const period = { startsOn: "2026-12-02", endsOn: "2026-12-20", everyWeeks: 2 };
    const days = plannedDays(period, [slot(["A", "B"], [1, 3, 5])], []);
    expect(days.map(({ day, themeId }) => `${day.slice(5)} ${String(themeId)}`)).toEqual([
      "12-02 A",
      "12-04 A",
      "12-14 B",
      "12-16 B",
      "12-18 B",
    ]);
  });

  it("dit le jour de la semaine, du lundi au dimanche, avant comme après son repère", () => {
    expect(["2026-12-21", "2026-12-27", "2023-12-31"].map(weekdayOf)).toEqual([1, 7, 7]);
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
