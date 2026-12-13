import { InvalidLocalizedTextError } from "../../../../../../../platform/i18n/localized-text.js";
import {
  DuplicateMeasurementError,
  DuplicateSizeCodeError,
  EmptySizeChartError,
  InvalidMeasurementError,
  InvalidSizeCodeError,
  SizeChartNotActiveError,
  SizeChartNotArchivedError,
  SizeChartNotFoundError,
  SizeCodeTakenError,
  SizeOrderNotAPermutationError,
  UnknownSizeError,
} from "../../errors/size-chart-errors.js";
import { Measurement } from "../../value-objects/measurement.js";
import { SizeChart } from "../size-chart.js";

function adult(): SizeChart {
  return SizeChart.declare({
    id: "chart-1",
    name: { fr: "Adulte", en: "Adult" },
    sizes: [
      { id: "s-s", code: "S" },
      { id: "s-m", code: "M" },
      { id: "s-l", code: "L" },
    ],
  });
}

const chest = (min: number, max?: number) => Measurement.of({ fr: "Tour de poitrine" }, min, max);

describe("SizeChart.declare", () => {
  it("déclare une grille en service, ses tailles dans l'ordre saisi", () => {
    const chart = adult();

    expect(chart.status).toBe("active");
    expect(chart.name).toEqual({ fr: "Adulte", en: "Adult" });
    expect(chart.codes).toEqual(["S", "M", "L"]);
    expect(chart.sizes.every((size) => !size.retired && size.measurements.length === 0)).toBe(true);
  });

  it("garde un libellé traduisible, et tient un libellé vide pour absent", () => {
    const chart = SizeChart.declare({
      id: "baby",
      name: { fr: "Bébé" },
      sizes: [
        { id: "a", code: "3M", label: { fr: "3 mois" } },
        { id: "b", code: "6M", label: { fr: "  " } },
      ],
    });

    expect(chart.sizes.map((size) => size.label)).toEqual([{ fr: "3 mois" }, null]);
  });

  it("refuse une grille vide", () => {
    expect(() => SizeChart.declare({ id: "x", name: { fr: "Vide" }, sizes: [] })).toThrow(
      EmptySizeChartError,
    );
  });

  it("refuse un code en double, casse comprise", () => {
    expect(() =>
      SizeChart.declare({
        id: "x",
        name: { fr: "Adulte" },
        sizes: [
          { id: "a", code: "M" },
          { id: "b", code: " m " },
        ],
      }),
    ).toThrow(DuplicateSizeCodeError);
  });

  it("refuse un nom vide", () => {
    expect(() =>
      SizeChart.declare({ id: "x", name: { fr: " " }, sizes: [{ id: "a", code: "M" }] }),
    ).toThrow(InvalidLocalizedTextError);
  });

  it("refuse un code vide", () => {
    expect(() =>
      SizeChart.declare({ id: "x", name: { fr: "A" }, sizes: [{ id: "a", code: "  " }] }),
    ).toThrow(InvalidSizeCodeError);
  });
});

describe("SizeChart.addSize", () => {
  it("ajoute à la fin par défaut", () => {
    const chart = adult();
    chart.addSize({ id: "s-xl", code: "XL" });

    expect(chart.codes).toEqual(["S", "M", "L", "XL"]);
  });

  it("ajoute juste après la taille nommée", () => {
    const chart = adult();
    chart.addSize({ id: "s-xs", code: "XS" }, "s");

    expect(chart.codes).toEqual(["S", "XS", "M", "L"]);
  });

  it("refuse un code déjà présent", () => {
    expect(() => adult().addSize({ id: "z", code: "m" })).toThrow(SizeCodeTakenError);
  });

  it("refuse un code déjà présent même retiré, et dit de le restaurer", () => {
    const chart = adult();
    chart.retireSize("M");

    expect(() => chart.addSize({ id: "z", code: "M" })).toThrow(/retirée : restaurez-la/u);
  });

  it("refuse une position après une taille inconnue", () => {
    expect(() => adult().addSize({ id: "z", code: "XL" }, "XXXL")).toThrow(UnknownSizeError);
  });
});

describe("SizeChart.reorder", () => {
  it("range les tailles dans l'ordre donné", () => {
    const chart = adult();

    expect(chart.reorder(["L", "m", "S"])).toBe(true);
    expect(chart.codes).toEqual(["L", "M", "S"]);
  });

  it("ne change rien sur le même ordre", () => {
    expect(adult().reorder(["S", "M", "L"])).toBe(false);
  });

  it("exige les tailles retirées dans la permutation", () => {
    const chart = adult();
    chart.retireSize("L");

    expect(() => chart.reorder(["M", "S"])).toThrow(SizeOrderNotAPermutationError);
    expect(chart.reorder(["L", "M", "S"])).toBe(true);
  });

  it.each([
    ["une taille manquante", ["S", "M"]],
    ["une taille inconnue", ["S", "M", "L", "XL"]],
    ["une taille en double", ["S", "M", "M", "L"]],
  ])("refuse %s", (_case, codes) => {
    expect(() => adult().reorder(codes)).toThrow(SizeOrderNotAPermutationError);
  });
});

describe("SizeChart.retireSize / restoreSize", () => {
  it("retire une taille sans la sortir de la grille, puis la restaure", () => {
    const chart = adult();

    expect(chart.retireSize("M")).toBe(true);
    expect(chart.codes).toEqual(["S", "M", "L"]);
    expect(chart.sizes[1]?.retired).toBe(true);
    expect(chart.retireSize("M")).toBe(false);
    expect(chart.restoreSize("M")).toBe(true);
    expect(chart.sizes[1]?.retired).toBe(false);
    expect(chart.restoreSize("M")).toBe(false);
  });

  it("refuse une taille inconnue", () => {
    expect(() => adult().retireSize("XL")).toThrow(UnknownSizeError);
  });
});

describe("SizeChart.setMeasurements", () => {
  it("pose le guide d'une taille, exact ou en fourchette", () => {
    const chart = adult();

    expect(
      chart.setMeasurements("M", [chest(960, 1000), Measurement.of({ fr: "Longueur" }, 720)]),
    ).toBe(true);
    const measures = chart.sizes[1]?.measurements ?? [];
    expect(measures.map((m) => [m.name.fr, m.minMm, m.maxMm, m.isExact])).toEqual([
      ["Tour de poitrine", 960, 1000, false],
      ["Longueur", 720, 720, true],
    ]);
  });

  it("ne change rien sur le même guide, et l'efface par une liste vide", () => {
    const chart = adult();
    chart.setMeasurements("M", [chest(960)]);

    expect(chart.setMeasurements("M", [chest(960)])).toBe(false);
    expect(chart.setMeasurements("M", [])).toBe(true);
    expect(chart.sizes[1]?.measurements).toEqual([]);
  });

  it("refuse deux mesures du même nom", () => {
    expect(() => adult().setMeasurements("M", [chest(900), chest(950)])).toThrow(
      DuplicateMeasurementError,
    );
  });

  it("refuse une taille inconnue", () => {
    expect(() => adult().setMeasurements("XL", [chest(900)])).toThrow(UnknownSizeError);
  });
});

describe("SizeChart.rename", () => {
  it("renomme, et ne change rien sur le même nom", () => {
    const chart = adult();

    expect(chart.rename({ fr: "Adulte", en: "Adult" })).toBe(false);
    expect(chart.rename({ fr: "Adulte unisexe" })).toBe(true);
    expect(chart.name).toEqual({ fr: "Adulte unisexe" });
  });

  it("refuse un nom vide", () => {
    expect(() => adult().rename({ fr: "" })).toThrow(InvalidLocalizedTextError);
  });
});

describe("SizeChart — archiver, restaurer, supprimer", () => {
  it("archive, restaure, et ne bouge pas sur un geste déjà fait", () => {
    const chart = adult();

    expect(chart.restore()).toBe(false);
    expect(chart.archive()).toBe(true);
    expect(chart.archive()).toBe(false);
    expect(chart.status).toBe("archived");
    expect(chart.restore()).toBe(true);
    expect(chart.status).toBe("active");
  });

  it("refuse de modifier une grille archivée", () => {
    const chart = adult();
    chart.archive();

    expect(() => chart.rename({ fr: "Autre" })).toThrow(SizeChartNotActiveError);
    expect(() => chart.addSize({ id: "z", code: "XL" })).toThrow(SizeChartNotActiveError);
    expect(() => chart.reorder(["L", "M", "S"])).toThrow(SizeChartNotActiveError);
    expect(() => chart.retireSize("M")).toThrow(SizeChartNotActiveError);
    expect(() => chart.setMeasurements("M", [])).toThrow(SizeChartNotActiveError);
  });

  it("ne supprime que depuis l'archive", () => {
    const chart = adult();

    expect(() => chart.delete()).toThrow(SizeChartNotArchivedError);
    chart.archive();
    chart.delete();
    expect(chart.status).toBe("deleted");
  });

  it("une grille supprimée n'existe plus pour aucun geste", () => {
    const chart = adult();
    chart.archive();
    chart.delete();

    expect(() => chart.restore()).toThrow(SizeChartNotFoundError);
    expect(() => chart.archive()).toThrow(SizeChartNotFoundError);
    expect(() => chart.rename({ fr: "Autre" })).toThrow(SizeChartNotFoundError);
  });
});

describe("SizeChart — persistance", () => {
  it("se relit à l'identique de ce qu'elle a rangé", () => {
    const chart = adult();
    chart.retireSize("S");
    chart.setMeasurements("L", [chest(1040, 1080)]);
    chart.archive();

    const snapshot = chart.toPersistence();

    expect(SizeChart.rehydrate(snapshot).toPersistence()).toEqual(snapshot);
  });
});

describe("SizeChart — frontières", () => {
  it("un code rogné et en autre casse est le même code, à la déclaration comme à l'ajout", () => {
    expect(() =>
      SizeChart.declare({
        id: "c",
        name: { fr: "Grille" },
        sizes: [
          { id: "a", code: "xl" },
          { id: "b", code: " XL " },
        ],
      }),
    ).toThrow(DuplicateSizeCodeError);
    expect(() => adult().addSize({ id: "z", code: " m " })).toThrow(SizeCodeTakenError);
  });

  it("un refus d'ajout laisse la grille intacte", () => {
    const chart = adult();
    const before = chart.toPersistence();

    expect(() => chart.addSize({ id: "z", code: "M" })).toThrow(SizeCodeTakenError);
    expect(() => chart.addSize({ id: "z", code: "XL" }, "nope")).toThrow(UnknownSizeError);

    expect(chart.toPersistence()).toEqual(before);
  });

  it("ajoute après la dernière, et après une taille retirée, sans tenir compte de la casse", () => {
    const chart = adult();
    chart.retireSize("M");

    chart.addSize({ id: "x1", code: "XL" }, "l");
    chart.addSize({ id: "x2", code: "XM" }, "m");

    expect(chart.codes).toEqual(["S", "M", "XM", "L", "XL"]);
  });

  it("une taille retirée garde son code pris, et le refus dit de la restaurer", () => {
    const chart = adult();
    chart.retireSize("m");

    expect(() => chart.addSize({ id: "z", code: "M" })).toThrow(/retirée : restaurez-la/u);
  });

  it("retirer deux fois, restaurer une taille jamais retirée : rien ne bouge", () => {
    const chart = adult();

    expect(chart.restoreSize("M")).toBe(false);
    expect(chart.retireSize("M")).toBe(true);
    expect(chart.retireSize("M")).toBe(false);
    expect(chart.restoreSize("m")).toBe(true);
    expect(chart.restoreSize("M")).toBe(false);
  });

  it("une taille retirée garde sa place, ses mesures et son id", () => {
    const chart = adult();
    chart.setMeasurements("M", [chest(900, 950)]);

    chart.retireSize("M");

    const m = chart.sizes[1];
    expect([m?.id, m?.code.value, m?.retired, m?.measurements.length]).toEqual([
      "s-m",
      "M",
      true,
      1,
    ]);
  });

  it("une taille retirée peut encore être mesurée et déplacée", () => {
    const chart = adult();
    chart.retireSize("S");

    expect(chart.setMeasurements("S", [chest(800)])).toBe(true);
    expect(chart.reorder(["M", "S", "L"])).toBe(true);
    expect(chart.codes).toEqual(["M", "S", "L"]);
  });

  it("réordonner sans les tailles retirées est refusé et laisse l'ordre", () => {
    const chart = adult();
    chart.retireSize("M");

    expect(() => chart.reorder(["L", "S"])).toThrow(SizeOrderNotAPermutationError);
    expect(chart.codes).toEqual(["S", "M", "L"]);
  });

  it("réordonner avec des codes en autre casse range selon la grille, pas selon la saisie", () => {
    const chart = adult();

    chart.reorder(["l", "m", "s"]);

    expect(chart.codes).toEqual(["L", "M", "S"]);
  });

  it("le même ordre redit en autre casse ne change rien", () => {
    expect(adult().reorder(["s", "m", "l"])).toBe(false);
  });

  /**
   * Régression : « Épaule » et « Epaule » passaient pour deux mesures, alors que
   * les noms de couleur se comparaient déjà sans accents.
   */
  it("deux mesures du même nom aux accents près sont refusées", () => {
    const chart = adult();

    expect(() =>
      chart.setMeasurements("M", [
        Measurement.of({ fr: "Épaule" }, 400),
        Measurement.of({ fr: "Epaule" }, 410),
      ]),
    ).toThrow(DuplicateMeasurementError);
  });

  it("deux mesures du même nom, à la casse près, sont refusées ; à une langue près, non", () => {
    const chart = adult();

    expect(() =>
      chart.setMeasurements("M", [
        Measurement.of({ fr: "Tour de poitrine" }, 900),
        Measurement.of({ fr: "TOUR DE POITRINE" }, 950),
      ]),
    ).toThrow(DuplicateMeasurementError);
    expect(
      chart.setMeasurements("M", [
        Measurement.of({ fr: "Tour de poitrine", en: "Chest" }, 900),
        Measurement.of({ fr: "Longueur", en: "Chest" }, 700),
      ]),
    ).toBe(true);
  });

  it("un guide refusé laisse l'ancien guide", () => {
    const chart = adult();
    chart.setMeasurements("M", [chest(900)]);

    expect(() => chart.setMeasurements("M", [chest(1), chest(2)])).toThrow(
      DuplicateMeasurementError,
    );

    expect(chart.sizes[1]?.measurements.map((m) => m.minMm)).toEqual([900]);
  });

  it("changer l'ordre des mesures est un changement, effacer deux fois n'en est pas un", () => {
    const chart = adult();
    const length = Measurement.of({ fr: "Longueur" }, 700);
    chart.setMeasurements("M", [chest(900), length]);

    expect(chart.setMeasurements("M", [length, chest(900)])).toBe(true);
    expect(chart.setMeasurements("M", [])).toBe(true);
    expect(chart.setMeasurements("M", [])).toBe(false);
  });

  it("une mesure exacte et la fourchette fermée équivalente sont le même guide", () => {
    const chart = adult();
    chart.setMeasurements("M", [chest(900)]);

    expect(chart.setMeasurements("M", [chest(900, 900)])).toBe(false);
    expect(chart.setMeasurements("M", [chest(900, 901)])).toBe(true);
  });

  it("mesurer une taille inconnue ne touche rien", () => {
    const chart = adult();
    const before = chart.toPersistence();

    expect(() => chart.setMeasurements("XXL", [chest(1)])).toThrow(UnknownSizeError);
    expect(chart.toPersistence()).toEqual(before);
  });

  it("un renommage ne vide qu'une traduction : l'anglais retiré est un changement", () => {
    const chart = adult();

    expect(chart.rename({ fr: "Adulte", en: "" })).toBe(true);
    expect(chart.name).toEqual({ fr: "Adulte" });
    expect(chart.rename({ fr: "Adulte", en: "   " })).toBe(false);
  });

  it("un libellé tout blanc est absent ; sans français il est refusé ; null efface", () => {
    const chart = SizeChart.declare({
      id: "c",
      name: { fr: "Bébé" },
      sizes: [
        { id: "a", code: "3M", label: { fr: "  ", en: "" } },
        { id: "b", code: "6M", label: null },
        { id: "c", code: "9M", label: { fr: "9 mois", it: "9 mesi" } },
      ],
    });

    expect(chart.sizes.map((s) => s.label)).toEqual([null, null, { fr: "9 mois", it: "9 mesi" }]);
    expect(() =>
      SizeChart.declare({
        id: "d",
        name: { fr: "Bébé" },
        sizes: [{ id: "a", code: "3M", label: { en: "3 months" } }],
      }),
    ).toThrow(InvalidLocalizedTextError);
  });

  it("une grille archivée puis restaurée garde tailles, retraits et mesures", () => {
    const chart = adult();
    chart.retireSize("S");
    chart.setMeasurements("L", [chest(1000, 1040)]);
    const before = chart.toPersistence();

    chart.archive();
    chart.restore();

    expect(chart.toPersistence()).toEqual({ ...before, status: "active" });
  });

  it("une grille supprimée refuse aussi les gestes sur ses tailles", () => {
    const chart = adult();
    chart.archive();
    chart.delete();

    expect(() => chart.addSize({ id: "z", code: "XL" })).toThrow(SizeChartNotFoundError);
    expect(() => chart.reorder(["S", "M", "L"])).toThrow(SizeChartNotFoundError);
    expect(() => chart.retireSize("S")).toThrow(SizeChartNotFoundError);
    expect(() => chart.setMeasurements("S", [])).toThrow(SizeChartNotFoundError);
    expect(() => chart.delete()).toThrow(SizeChartNotFoundError);
  });

  it("se relit avec l'italien du nom, des libellés et des mesures (aucune langue perdue)", () => {
    const chart = SizeChart.declare({
      id: "c",
      name: { fr: "Bébé", en: "Baby", it: "Bebè" },
      sizes: [{ id: "a", code: "3M", label: { fr: "3 mois", en: "3 months", it: "3 mesi" } }],
    });
    chart.setMeasurements("3M", [
      Measurement.of({ fr: "Taille", en: "Height", it: "Altezza" }, 560, 620),
    ]);

    const reread = SizeChart.rehydrate(chart.toPersistence());

    expect(reread.name).toEqual({ fr: "Bébé", en: "Baby", it: "Bebè" });
    expect(reread.sizes[0]?.label).toEqual({ fr: "3 mois", en: "3 months", it: "3 mesi" });
    expect(reread.sizes[0]?.measurements[0]?.name).toEqual({
      fr: "Taille",
      en: "Height",
      it: "Altezza",
    });
  });

  it("refuse de relire une mesure corrompue ou un code hors bornes", () => {
    const snapshot = adult().toPersistence();
    const [first, ...rest] = snapshot.sizes;
    if (first === undefined) {
      throw new Error("grille de test vide");
    }

    expect(() =>
      SizeChart.rehydrate({
        ...snapshot,
        sizes: [{ ...first, measurements: [{ name: { fr: "T" }, minMm: 10, maxMm: 5 }] }, ...rest],
      }),
    ).toThrow(InvalidMeasurementError);
    expect(() =>
      SizeChart.rehydrate({ ...snapshot, sizes: [{ ...first, code: "X".repeat(21) }, ...rest] }),
    ).toThrow(InvalidSizeCodeError);
  });
});
