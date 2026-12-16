import { weeksFrom } from "../../../../shared/domain/iso-week.js";
import {
  companyVelocity,
  coverageTenths,
  referenceVelocity,
  reliabilityOf,
  velocityOver,
} from "../sales-velocity.js";

const MONDAYS = weeksFrom("2026-01-05", 53);
/** Des semaines finissant à la dernière : `-1` est une rupture où `99` pièces se sont vendues. */
const weeks = (...sold: readonly number[]) =>
  MONDAYS.map((monday, index) => {
    const value = sold[index - (MONDAYS.length - sold.length)] ?? -1;
    return value < 0
      ? { monday, sold: 99, stockedOut: true }
      : { monday, sold: value, stockedOut: false };
  });

describe("La vitesse de vente", () => {
  it("sans aucune semaine : pas de chiffre", () => {
    expect(velocityOver([], 4)).toEqual({ window: 4, weeks: 0, pieces: 0, perWeekMilli: null });
    expect(velocityOver(weeks(), 52).perWeekMilli).toBeNull();
    expect(referenceVelocity([]).perWeekMilli).toBeNull();
  });

  it("en rayon sans rien vendre, c'est zéro, pas l'inconnu", () => {
    expect(velocityOver(weeks(0, 0, 0, 0), 4).perWeekMilli).toBe(0);
  });

  it("sort une semaine de rupture des deux côtés", () => {
    expect(velocityOver(weeks(10, -1, 20, 3), 4)).toEqual({
      ...{ window: 4, weeks: 3, pieces: 33, perWeekMilli: 11_000 },
    });
  });

  it("ne regarde que sa fenêtre", () => {
    const history = weeks(100, 1, 1, 1, 1);
    expect(velocityOver(history, 4).perWeekMilli).toBe(1_000);
    expect(velocityOver(history, 12).perWeekMilli).toBe(20_800);
  });

  it("prend le trimestre, ou l'année quand il a moins de quatre semaines observées", () => {
    const quarter = Array.from({ length: 12 }, () => 5);
    expect(referenceVelocity(weeks(100, ...quarter))).toMatchObject({
      ...{ window: 12, perWeekMilli: 5_000 },
    });
    const drought = [8, 8, 8, 8, ...Array.from({ length: 9 }, () => -1), 2, 2, 2];
    expect(referenceVelocity(weeks(...drought))).toMatchObject({ window: 52, weeks: 7 });
  });

  it("additionne les points de vente qu'on connaît", () => {
    const [shop, web, fresh] = [weeks(4, 4, 4, 4), weeks(1, 1, 1, 1), weeks()].map((one) =>
      velocityOver(one, 4),
    );
    expect(companyVelocity([shop, web, fresh].filter((one) => one !== undefined))).toBe(5_000);
    expect(companyVelocity(fresh === undefined ? [] : [fresh])).toBeNull();
    expect(companyVelocity([])).toBeNull();
  });

  it("la couverture se dit au dixième de semaine, et pas du tout quand rien ne se vend", () => {
    expect(coverageTenths(10, 3_000)).toBe(33);
    expect(coverageTenths(0, 3_000)).toBe(0);
    expect(coverageTenths(10, 0)).toBeNull();
    expect(coverageTenths(10, null)).toBeNull();
  });

  it.each([
    [0, "none", "Aucune semaine de ventes : pas de prévision."],
    [1, "weak", "1 semaine de ventes seulement."],
    [2, "weak", "2 semaines de ventes seulement."],
    [4, "fair", "4 semaines de ventes."],
    [12, "good", "12 semaines de ventes."],
  ])("%s semaines : %s", (count, level, note) => {
    expect(reliabilityOf(count)).toEqual({ level, weeks: count, note });
  });
});
