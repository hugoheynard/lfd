import { finishedWeeks, isoWeekOf, weeksFrom } from "../../../../shared/domain/iso-week.js";
import { SeasonalIndex } from "../seasonality.js";

/** 2026 est une année longue : sa semaine 53 commence le 28 décembre. */
const MONDAYS = finishedWeeks("2027-02-01", 53);
const history = (soldIn: (week: number) => number, from = 0) => ({
  soldByMonday: new Map(MONDAYS.map((monday) => [monday, soldIn(isoWeekOf(monday).week)])),
  firstOnSale: MONDAYS[from] ?? null,
});

describe("L'indice de saisonnalité", () => {
  it.each([
    ["rien ne s'est jamais vendu", { soldByMonday: new Map<string, number>(), firstOnSale: null }],
    ["moins d'un an", history(() => 5, 2)],
    ["un an en rayon sans une vente", history(() => 0)],
  ])("%s : il vaut un partout, et le dit", (_, known) => {
    const index = SeasonalIndex.learn(known, MONDAYS);
    expect(index.learned).toBe(false);
    expect(MONDAYS.map((monday) => index.at(monday)).every((value) => value === 1_000)).toBe(true);
    expect(index.factor(MONDAYS.slice(0, 4), MONDAYS.slice(10, 14))).toBe(1_000);
  });

  it("des ventes égales donnent un indice égal", () => {
    const index = SeasonalIndex.learn(
      history(() => 5, 1),
      MONDAYS,
    );
    expect(index.learned).toBe(true);
    expect(index.factor(MONDAYS.slice(0, 12), MONDAYS.slice(20, 30))).toBe(1_000);
  });

  it("amène la vitesse d'un creux à celle d'un pic, par le rapport des deux", () => {
    const index = SeasonalIndex.learn(
      history((week) => (week >= 27 && week <= 35 ? 30 : 10)),
      MONDAYS,
    );
    const summer = weeksFrom("2027-07-05", 4);
    const spring = weeksFrom("2027-04-05", 4);
    expect(index.factor(spring, summer)).toBe(3_000);
    expect(index.factor(summer, spring)).toBe(333);
    expect(index.factor(summer, summer)).toBe(1_000);
  });

  it("ne divise pas par une saison où rien ne s'est vendu", () => {
    const index = SeasonalIndex.learn(
      history((week) => (week <= 10 ? 0 : 5)),
      MONDAYS,
    );
    const winter = weeksFrom("2027-01-04", 4);
    expect(index.factor(winter, weeksFrom("2027-05-03", 4))).toBe(1_000);
    expect(index.factor(weeksFrom("2027-05-03", 4), winter)).toBe(0);
  });

  it("une semaine 53 jamais vue ressemble à la 52", () => {
    const plain = finishedWeeks("2026-01-12", 52);
    const index = SeasonalIndex.learn(
      {
        soldByMonday: new Map(
          plain.map((monday) => [monday, isoWeekOf(monday).week === 52 ? 50 : 10]),
        ),
        firstOnSale: plain[0] ?? null,
      },
      plain,
    );
    expect(index.at("2026-12-28")).toBe(index.at("2026-12-21"));
    expect(index.at("2026-12-28")).toBeGreaterThan(1_000);
  });
});
