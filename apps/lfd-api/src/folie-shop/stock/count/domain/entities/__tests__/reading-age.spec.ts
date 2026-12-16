import { InvalidReadingAgeError } from "../../errors/count-errors.js";
import { ShelfBook } from "../../../../shelf/domain/shelf-book.js";
import { MovedWhileCountedError } from "../../errors/count-errors.js";
import { READING_AGE_MAX_SECONDS, readingInstant } from "../reading-age.js";
import { by, finishing, later, opened, place } from "./count-fixtures.js";

/** Dix pièces sur l'étagère, qui a bougé pour la dernière fois à `movedAt`. */
const shelf = (onHand: number, movedAt: Date | null) =>
  new ShelfBook([
    {
      ...{ binId: "w-gen", binCode: "GENERAL", founding: true, sku: "TEE", corrections: 0 },
      ...{ holdings: [{ locationId: "w", onHand, picked: 0 }], lastMovedAt: movedAt },
    },
  ]);
const reading = (scanId: string, ageSeconds?: number) => ({
  ...{ scanId, binId: "w-gen", code: "TEE" },
  ...(ageSeconds === undefined ? {} : { ageSeconds }),
});
const found = { sku: "TEE", binCode: "GENERAL" };

describe("une lecture faite sans réseau", () => {
  it("l'étagère a bougé depuis : la ligne se recompte, dit pourquoi, et retient la fin", () => {
    const count = opened(shelf(10, null));
    const after = shelf(6, later(8));
    count.record(reading("a", 300), found, by("ben", after, later(10)));
    expect(count.lines[0]).toMatchObject({
      ...{ counted: 1, moved: true, recountReason: "moved_since_reading" },
    });
    expect(() => {
      count.finish(finishing(after));
    }).toThrow(MovedWhileCountedError);
  });

  it("une lecture fraîche de plus ne l'efface pas ; la remise à zéro, si", () => {
    const count = opened(shelf(10, null));
    const after = shelf(6, later(8));
    count.record(reading("a", 300), found, by("ben", after, later(10)));
    count.record(reading("b", 0), found, by("ben", after, later(10)));
    expect(count.lines[0]).toMatchObject({ counted: 2, recountReason: "moved_since_reading" });
    count.recount("r", "w-gen", "TEE", { by: "ben", at: later(11) });
    expect(count.lines[0]).toMatchObject({ counted: null, moved: false, recountReason: null });
    count.record(reading("c", 0), found, by("ben", after, later(12)));
    expect(count.lines[0]).toMatchObject({ counted: 1, moved: false, recountReason: null });
  });

  it("l'étagère a bougé avant la lecture : rien à recompter, et la ligne est datée de la lecture", () => {
    const count = opened(shelf(10, null));
    const after = shelf(6, later(2));
    count.record(reading("a", 60), found, by("ben", after, later(10)));
    expect(count.lines[0]).toMatchObject({ moved: false, recountReason: null, lastBalance: 6 });
    expect(count.lines[0]?.countedAt).toEqual(readingInstant(later(10), 60));
  });

  it("un compté à la main suit la même règle, et un compté frais le remplace", () => {
    const count = opened(shelf(10, null));
    const after = shelf(6, later(8));
    const stale = { ...by("ben", after, later(10)), ageSeconds: 300 };
    count.setCounted("e1", place("w-gen", "TEE"), 10, stale);
    expect(count.lines[0]).toMatchObject({ counted: 10, moved: true });
    count.setCounted("e2", place("w-gen", "TEE"), 6, by("ben", after, later(11)));
    expect(count.lines[0]).toMatchObject({ counted: 6, moved: false, recountReason: null });
    expect(count.newEntries.map((entry) => entry.ageSeconds)).toEqual([300, null]);
  });

  it("sans ancienneté, rien ne change : le solde du moment, même si l'étagère vient de bouger", () => {
    const count = opened(shelf(10, null));
    count.record(reading("a"), found, by("ben", shelf(6, later(10)), later(10)));
    expect(count.lines[0]).toMatchObject({ moved: false, lastBalance: 6, countedAt: later(10) });
  });

  it.each([-1, 0.5, READING_AGE_MAX_SECONDS + 1, Number.NaN])("refuse l'ancienneté %d", (age) => {
    expect(() => readingInstant(later(0), age)).toThrow(InvalidReadingAgeError);
  });

  it("se place dans la seconde d'avant : un mouvement de la même seconde n'est pas raté", () => {
    expect(readingInstant(new Date(10_000), 3)).toEqual(new Date(6_000));
    expect(readingInstant(new Date(10_000), READING_AGE_MAX_SECONDS).getTime()).toBeLessThan(0);
  });
});
