import { InvalidCompositionError } from "../../errors/garment-errors.js";
import { Composition, FIBRE_CODES, FIBRES } from "../composition.js";

describe("Composition", () => {
  it("range les fibres par part décroissante, puis dans l'ordre de la liste à égalité", () => {
    const composition = Composition.of([
      { fibre: "elastane", percent: 5 },
      { fibre: "cotton", percent: 95 },
    ]);

    expect(composition.lines).toEqual([
      { fibre: "cotton", percent: 95 },
      { fibre: "elastane", percent: 5 },
    ]);
    expect(composition.label).toBe("95 % coton, 5 % élasthanne");
    expect(
      Composition.of([
        { fibre: "polyester", percent: 50 },
        { fibre: "cotton", percent: 50 },
      ]).lines.map((line) => line.fibre),
    ).toEqual(["cotton", "polyester"]);
  });

  it("deux saisies dans un ordre différent sont la même composition", () => {
    const a = Composition.of([
      { fibre: "cotton", percent: 60 },
      { fibre: "polyester", percent: 40 },
    ]);
    const b = Composition.of([
      { fibre: "polyester", percent: 40 },
      { fibre: "cotton", percent: 60 },
    ]);

    expect(a.equals(b)).toBe(true);
    expect(a.equals(Composition.of([{ fibre: "cotton", percent: 100 }]))).toBe(false);
  });

  it.each([
    [99, [{ fibre: "cotton", percent: 99 }]],
    [
      101,
      [
        { fibre: "cotton", percent: 96 },
        { fibre: "elastane", percent: 5 },
      ],
    ],
  ])("refuse une somme de %i %%", (sum, lines) => {
    expect(() => Composition.of(lines)).toThrow(InvalidCompositionError);
    expect(() => Composition.of(lines)).toThrow(`font ${String(sum)} %`);
  });

  it("refuse une fibre citée deux fois, en la nommant", () => {
    expect(() =>
      Composition.of([
        { fibre: "cotton", percent: 50 },
        { fibre: "cotton", percent: 50 },
      ]),
    ).toThrow("« coton » est citée deux fois");
  });

  it.each(["organic_cotton", "recycled_polyester"])(
    "refuse %p : « biologique » et « recyclé » sont des allégations, pas des fibres",
    (fibre) => {
      expect(() => Composition.of([{ fibre, percent: 100 }])).toThrow(InvalidCompositionError);
    },
  );

  it("refuse une fibre hors de la liste", () => {
    expect(() => Composition.of([{ fibre: "kevlar", percent: 100 }])).toThrow(
      "« kevlar » n'est pas une fibre de la liste",
    );
  });

  it.each([0, -5, 12.5, 101])("refuse un pourcentage de %p", (percent) => {
    expect(() =>
      Composition.of([
        { fibre: "cotton", percent: 100 },
        { fibre: "elastane", percent },
      ]),
    ).toThrow(InvalidCompositionError);
  });

  it("refuse une composition sans fibre", () => {
    expect(() => Composition.of([])).toThrow("ne cite aucune fibre");
  });

  it("nomme chaque fibre de la liste en français, sans doublon de libellé", () => {
    const labels = FIBRE_CODES.map((code) => FIBRES[code]);

    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.every((label) => label.trim().length > 0)).toBe(true);
  });

  it("accepte une seule fibre à 100 %", () => {
    expect(Composition.of([{ fibre: "silk", percent: 100 }]).label).toBe("100 % soie");
  });

  it("accepte les treize fibres de la liste, dont la somme fait 100", () => {
    const lines = FIBRE_CODES.map((fibre, index) => ({
      fibre,
      percent: index === FIBRE_CODES.length - 1 ? 4 : 8,
    }));

    const composition = Composition.of(lines);

    expect(FIBRE_CODES).toHaveLength(13);
    expect(composition.lines).toHaveLength(13);
    // Douze fibres à 8 % : elles restent dans l'ordre de la liste, la dernière (4 %) clôt.
    expect(composition.lines.map((line) => line.fibre)).toEqual([...FIBRE_CODES]);
  });

  // 99,5 + 0,5 fait 100 en flottant : seule la règle « entier » l'arrête.
  it("refuse deux demi-pourcentages dont la somme ferait 100", () => {
    expect(() =>
      Composition.of([
        { fibre: "cotton", percent: 99.5 },
        { fibre: "elastane", percent: 0.5 },
      ]),
    ).toThrow(InvalidCompositionError);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])("refuse un pourcentage de %p", (percent) => {
    expect(() => Composition.of([{ fibre: "cotton", percent }])).toThrow(InvalidCompositionError);
  });

  // La liste est en minuscules anglaises : on ne devine pas une casse ni un blanc.
  it.each(["Cotton", "COTTON", " cotton", "coton"])("refuse la fibre %p", (fibre) => {
    expect(() => Composition.of([{ fibre, percent: 100 }])).toThrow(InvalidCompositionError);
  });

  it("range trois fibres à égalité dans l'ordre de la liste, quel que soit l'ordre saisi", () => {
    const lines = [
      { fibre: "silk", percent: 20 },
      { fibre: "wool", percent: 20 },
      { fibre: "cotton", percent: 20 },
      { fibre: "linen", percent: 40 },
    ];

    expect(Composition.of(lines).lines.map((line) => line.fibre)).toEqual([
      "linen",
      "cotton",
      "wool",
      "silk",
    ]);
    expect(Composition.of([...lines].reverse()).equals(Composition.of(lines))).toBe(true);
  });

  it("une somme juste ne rattrape pas une ligne fautive", () => {
    expect(() =>
      Composition.of([
        { fibre: "cotton", percent: 100 },
        { fibre: "wool", percent: 0 },
      ]),
    ).toThrow(InvalidCompositionError);
  });
});
