import { InvalidLocalizedTextError } from "../../../../../../../platform/i18n/localized-text.js";
import { InvalidMeasurementError } from "../../errors/size-chart-errors.js";
import { Measurement } from "../measurement.js";

describe("Measurement", () => {
  it("tient une valeur exacte pour une fourchette fermée sur elle-même", () => {
    const length = Measurement.of({ fr: "Longueur" }, 720);

    expect([length.minMm, length.maxMm, length.isExact]).toEqual([720, 720, true]);
  });

  it("tient une fourchette", () => {
    const chest = Measurement.of({ fr: "Tour de poitrine", en: "Chest" }, 960, 1000);

    expect([chest.minMm, chest.maxMm, chest.isExact]).toEqual([960, 1000, false]);
    expect(chest.name).toEqual({ fr: "Tour de poitrine", en: "Chest" });
  });

  it("accepte zéro", () => {
    expect(Measurement.of({ fr: "Marge" }, 0).minMm).toBe(0);
  });

  it.each([
    ["une valeur négative", -1, undefined],
    ["un maximum négatif", 0, -5],
    ["une valeur non entière", 12.5, undefined],
    ["une fourchette inversée", 1000, 960],
  ])("refuse %s", (_case, min, max) => {
    expect(() => Measurement.of({ fr: "Tour" }, min, max)).toThrow(InvalidMeasurementError);
  });

  it("refuse une mesure sans nom", () => {
    expect(() => Measurement.of({ fr: "" }, 100)).toThrow(InvalidLocalizedTextError);
  });
});

describe("Measurement — frontières", () => {
  it.each([
    ["NaN", Number.NaN],
    ["l'infini", Number.POSITIVE_INFINITY],
  ])("refuse %s", (_case, value) => {
    expect(() => Measurement.of({ fr: "Tour" }, value)).toThrow(InvalidMeasurementError);
    expect(() => Measurement.of({ fr: "Tour" }, 0, value)).toThrow(InvalidMeasurementError);
  });

  it("accepte la fourchette 0–0 et dit qu'elle est exacte", () => {
    const zero = Measurement.of({ fr: "Marge" }, 0, 0);

    expect([zero.minMm, zero.maxMm, zero.isExact]).toEqual([0, 0, true]);
  });

  it("accepte une fourchette d'un millimètre, refuse celle qui dépasse d'un millimètre", () => {
    expect(Measurement.of({ fr: "Tour" }, 999, 1000).isExact).toBe(false);
    expect(() => Measurement.of({ fr: "Tour" }, 1000, 999)).toThrow(InvalidMeasurementError);
  });

  it("garde l'italien du nom, et retire une traduction vide", () => {
    const m = Measurement.of({ fr: "Tour", en: "", it: "Giro" }, 10);

    expect(m.name).toEqual({ fr: "Tour", it: "Giro" });
  });

  it("nomme la mesure fautive dans le refus", () => {
    expect(() => Measurement.of({ fr: "Longueur dos" }, 1000, 900)).toThrow(/Longueur dos/u);
  });
});
