import {
  InvalidFloorError,
  InvalidTableError,
  TableNumberTakenError,
  TooManyTablesError,
} from "../layout-errors.js";
import { assertTableSet, checkedFloor, checkedTable } from "../table-layout.js";
import { FLOOR, table } from "./tables.fixture.js";

describe("le sol d'une salle", () => {
  it.each([100, 20_000])("accepte %i cm", (side) => {
    expect(checkedFloor({ widthCm: side, lengthCm: side })).toEqual({
      widthCm: side,
      lengthCm: side,
    });
  });

  it.each([99, 20_001, 150.5, Number.NaN])("refuse %d cm", (side) => {
    expect(() => checkedFloor({ widthCm: side, lengthCm: 500 })).toThrow(InvalidFloorError);
    expect(() => checkedFloor({ widthCm: 500, lengthCm: side })).toThrow(InvalidFloorError);
  });
});

describe("une table dans sa salle", () => {
  it("accepte les bornes, et un centre posé sur le mur", () => {
    const small = table({ number: 1, widthCm: 40, lengthCm: 40, seats: 1, xCm: 0, yCm: 0 });
    const big = table({
      number: 2_147_483_647,
      shape: "rectangle",
      widthCm: 40,
      lengthCm: 2_000,
      seats: 60,
      rotationDeg: 359,
      xCm: 1_000,
      yCm: 1_000,
    });
    expect(checkedTable(small, FLOOR)).toEqual(small);
    expect(checkedTable(big, FLOOR)).toEqual(big);
  });

  it.each([
    ["numéro 0", { number: 0 }],
    ["numéro à virgule", { number: 410.5 }],
    ["numéro trop grand pour la base", { number: 2_147_483_648 }],
    ["ronde en face à face", { arrangement: "facing" as const }],
    ["une seule partie", { sections: [[1, 2, 3, 4, 5, 6, 7, 8]] }],
    [
      "une place oubliée",
      {
        sections: [
          [1, 2, 3],
          [4, 5, 6, 7],
        ],
      },
    ],
    [
      "une place dans deux parties",
      {
        sections: [
          [1, 2, 3, 4],
          [4, 5, 6, 7, 8],
        ],
      },
    ],
    ["une partie vide", { sections: [[1, 2, 3, 4, 5, 6, 7, 8], []] }],
    ["une place désactivée qu'elle n'a pas", { closedSeats: [9] }],
    ["toutes désactivées", { closedSeats: [1, 2, 3, 4, 5, 6, 7, 8] }],
    ["aucune place", { seats: 0 }],
    ["61 places", { seats: 61 }],
    ["trop petite", { widthCm: 39, lengthCm: 39 }],
    ["trop grande", { widthCm: 2_001, lengthCm: 2_001 }],
    ["ronde et ovale", { lengthCm: 200 }],
    ["tournée de 360", { rotationDeg: 360 }],
    ["tournée de -1", { rotationDeg: -1 }],
    ["centre à gauche de la salle", { xCm: -1 }],
    ["centre au-delà du mur", { yCm: 1_001 }],
  ])("refuse : %s", (_case, over) => {
    expect(() => checkedTable(table(over), FLOOR)).toThrow(InvalidTableError);
  });

  it("accepte un numéro de caisse, une découpe et des places désactivées", () => {
    const cut = table({
      number: 410,
      sections: [
        [1, 2, 3],
        [4, 5, 6, 7, 8],
      ],
      closedSeats: [8, 2],
    });
    expect(checkedTable(cut, FLOOR)).toEqual({ ...cut, closedSeats: [2, 8] });
  });

  it("nomme la table à corriger", () => {
    expect(() => checkedTable(table({ number: 12, seats: 61 }), FLOOR)).toThrow(/Table 12/u);
  });
});

describe("les tables d'une salle", () => {
  const many = (count: number) => Array.from({ length: count }, (_, i) => ({ number: i + 1 }));

  it("en accepte 200, pas 201", () => {
    expect(() => assertTableSet(many(200))).not.toThrow();
    expect(() => assertTableSet(many(201))).toThrow(TooManyTablesError);
  });

  it("refuse deux fois le même numéro", () => {
    expect(() => assertTableSet([{ number: 3 }, { number: 3 }])).toThrow(TableNumberTakenError);
  });
});
