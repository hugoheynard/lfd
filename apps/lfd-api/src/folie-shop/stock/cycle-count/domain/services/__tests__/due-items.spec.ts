import { CountCadence, type ItemClass } from "../../entities/count-cadence.js";
import { shiftMonths } from "../calendar-months.js";
import { dueItems, type CycleSituation, type OpenDoubt } from "../due-items.js";

/** Des jours comparés entre eux seulement. */
const TODAY = "2000-06-15";

const situation = (over: {
  readonly pieces?: Readonly<Record<string, number>>;
  readonly lastCountedOn?: Readonly<Record<string, string>>;
  readonly classes?: Readonly<Record<string, ItemClass>>;
  readonly doubts?: Readonly<Record<string, OpenDoubt>>;
  readonly counting?: readonly string[];
}): CycleSituation => ({
  pieces: new Map(Object.entries(over.pieces ?? {})),
  lastCountedOn: new Map(Object.entries(over.lastCountedOn ?? {})),
  classes: new Map(Object.entries(over.classes ?? {})),
  doubts: new Map(Object.entries(over.doubts ?? {})),
  beingCounted: (sku) => (over.counting ?? []).includes(sku),
  cadence: CountCadence.standard(),
  today: TODAY,
});
const skus = (over: Parameters<typeof situation>[0]) =>
  dueItems(situation(over)).map(({ sku }) => sku);
const doubt = (minute: number): OpenDoubt => ({ binId: "b", raisedAt: new Date(minute * 60_000) });

describe("dueItems", () => {
  it("les douteux, les jamais comptés, puis les plus en retard", () => {
    expect(
      skus({
        pieces: { LATE: 1, LATER: 1, NEVER: 1, DOUBT: 1, FRESH: 1 },
        lastCountedOn: {
          ...{ LATE: "1999-01-01", LATER: "1999-03-01", DOUBT: TODAY, FRESH: "2000-06-14" },
        },
        doubts: { DOUBT: doubt(1) },
      }),
    ).toEqual(["DOUBT", "NEVER", "LATE", "LATER"]);
  });

  it("le plus ancien signal d'abord ; parmi les jamais comptés, A avant B avant C", () => {
    expect(
      skus({
        pieces: { X: 1, Y: 1, Z: 1 },
        classes: { X: "B", Z: "A" },
        doubts: { SECOND: doubt(2), FIRST: doubt(1) },
      }),
    ).toEqual(["FIRST", "SECOND", "Z", "X", "Y"]);
  });

  it("chaque classe a sa fréquence, et l'échéance compte le jour même", () => {
    const counted = { A1: "2000-05-15", B1: "2000-05-15", C1: "1999-06-15", C2: "1999-06-16" };
    expect(
      skus({
        pieces: { A1: 1, B1: 1, C1: 1, C2: 1 },
        lastCountedOn: counted,
        classes: { A1: "A", B1: "B" },
      }),
    ).toEqual(["A1", "C1"]);
  });

  it("un article douteux se compte même s'il n'a plus une pièce, pas un article vide sans doute", () => {
    expect(dueItems(situation({ doubts: { GONE: doubt(1) } }))).toMatchObject([
      { sku: "GONE", pieces: 0, itemClass: "C", lastCountedOn: null, dueOn: null },
    ]);
  });

  it("un article qu'un inventaire ouvert compte déjà n'y est pas, même douteux", () => {
    expect(skus({ pieces: { X: 1, Y: 1 }, doubts: { X: doubt(1) }, counting: ["X"] })).toEqual([
      "Y",
    ]);
  });
});

describe("shiftMonths", () => {
  it.each([
    ["2001-01-31", 1, "2001-02-28"],
    ["2000-01-31", 1, "2000-02-29"],
    ["2000-11-30", 3, "2001-02-28"],
    ["2000-12-15", 1, "2001-01-15"],
    ["2000-01-15", -12, "1999-01-15"],
    ["2000-01-31", -2, "1999-11-30"],
  ])("%s décalé de %i mois donne %s", (day, months, expected) => {
    expect(shiftMonths(day, months)).toBe(expected);
  });
});
