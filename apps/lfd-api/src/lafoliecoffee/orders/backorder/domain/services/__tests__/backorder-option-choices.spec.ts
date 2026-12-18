import { backorderLinesJson } from "../../../infrastructure/backorder.mapper.js";
import { backorderOptionChoicesOf } from "../backorder-option-choices.js";
import { backorderRemainderOf } from "../backorder-remainder.js";

const SLICED = {
  group: "og_slicing",
  groupName: "Tranchage",
  choice: "sliced",
  choiceLabel: "tranché",
  position: 0,
};
const ORIGIN = [
  { sku: "PAI", saleUnit: "piece" as const, optionChoices: [{ ...SLICED, quantity: 2 }] },
];
const said = (quantity: number) => [{ groupName: "Tranchage", choiceLabel: "tranché", quantity }];

/** Le reliquat de 4 pains dont 2 tranchés, dont 3 partent. */
function remainder(missingOptions?: ReturnType<typeof said>) {
  return backorderRemainderOf(
    [{ sku: "PAI", quantity: 4, saleUnit: "piece" }],
    [{ sku: "PAI", quantity: 3, ...(missingOptions === undefined ? {} : { missingOptions }) }],
  );
}

describe("les options du reliquat", () => {
  it("sans rien de dit : la règle d'office, le « sans » d'abord", () => {
    const [line] = remainder();
    expect(line?.options).toBeUndefined();
    expect(line && backorderOptionChoicesOf(ORIGIN, line)).toEqual([
      { group: "og_slicing", choice: "sliced", quantity: 1 },
    ]);
  });

  it("le coliseur dit que le pain manquant n'était pas tranché : le reliquat non plus", () => {
    const [line] = remainder([]);
    expect(line && backorderOptionChoicesOf(ORIGIN, line)).toEqual([]);
  });

  it("le coliseur dit qu'il l'était", () => {
    const [line] = remainder(said(1));
    expect(line && backorderOptionChoicesOf(ORIGIN, line)).toEqual([
      { group: "og_slicing", choice: "sliced", quantity: 1 },
    ]);
  });

  it("la colonne ne porte le champ que s'il a été dit", () => {
    expect(backorderLinesJson(remainder())).toEqual([
      { sku: "PAI", quantity: 1, sale_unit: "piece" },
    ]);
    expect(backorderLinesJson(remainder([]))).toEqual([
      { sku: "PAI", quantity: 1, sale_unit: "piece", missingOptions: [] },
    ]);
  });
});
