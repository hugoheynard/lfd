import { PackingListLayout } from "../../value-objects/packing-list-layout.js";
import { matchPackingList } from "../match-packing-list.js";
import { readPackingList, type PackingListRow } from "../read-packing-list.js";
import { correction, index, row } from "./packing-list-fixtures.js";

const matched = (overrides: Partial<PackingListRow>, fix?: ReturnType<typeof correction>) =>
  matchPackingList([row(overrides)], index(), fix === undefined ? [] : [fix])[0];

describe("matchPackingList : une cellule à ne pas croire", () => {
  it.each([
    [{ carton: "01/05/2000", faults: { carton: "date" } }, { carton: "1-5" }],
    [{ pieces: "#N/A", faults: { pieces: "erreur" } }, { pieces: 12 }],
    [{ code: "#N/A", faults: { code: "erreur" } }, { sku: "MUG" }],
  ])("la montre avec sa raison, et la correction la lève (%#)", (overrides, fix) => {
    expect(matched(overrides)).toMatchObject({ outcome: "problem", problem: "cell_unreadable" });
    expect(matched(overrides)?.message).toBe(Object.values(overrides.faults)[0]);
    expect(matched(overrides, correction(fix))?.outcome).toBe("matched");
  });

  it("une taille douteuse n'arrête pas une ligne que son code suffit à rattacher", () => {
    const size = { size: "08/06/2000", faults: { size: "date" } };
    expect(matched(size)?.outcome).toBe("matched");
    expect(matched({ ...size, code: "", supplierReference: "NB-T1" })).toMatchObject({
      problem: "cell_unreadable",
    });
  });

  it("une cellule vide dit sa raison là où son absence gêne", () => {
    const faults = { pieces: "sans résultat" };
    expect(matched({ pieces: "", faults })).toMatchObject({
      problem: "pieces_invalid",
      message: "sans résultat",
    });
  });
});

describe("matchPackingList : ce qu'écrit un tableur", () => {
  it.each([
    ["12,0", 12],
    ["12.00", 12],
  ])("lit « %s » pièces", (pieces, expected) => {
    expect(matched({ pieces })).toMatchObject({ outcome: "matched", pieces: expected });
  });

  // « 1,000 » vaut mille pour un fournisseur anglophone : le lire « 1 » perdrait 999 pièces.
  it.each([["12,5"], ["1,000"], ["12.000"], ["12,"]])("refuse « %s » pièces", (pieces) => {
    expect(matched({ pieces })?.problem).toBe("pieces_invalid");
  });

  it("retrouve un code-barres dont Excel a mangé le zéro de tête", () => {
    expect(matched({ code: "36000291452" })).toMatchObject({ outcome: "matched", sku: "MUG" });
  });

  it.each([
    [{ carton: "TOTAL", code: "" }],
    [{ carton: "", code: "Grand total" }],
    [{ carton: "", code: "" }],
  ])("montre une ligne de total au lieu de l'écarter seule (%#)", (overrides) => {
    expect(matched(overrides)).toMatchObject({ outcome: "problem" });
    expect(matched(overrides)?.message).toMatch(/total/u);
  });
});

describe("readPackingList : fusions et lignes sans annonce", () => {
  const layout = PackingListLayout.of({
    carton: "CTN",
    pieces: "QTY",
    code: "SKU",
    supplierReference: null,
    size: null,
    colour: null,
  });
  const headers = ["CTN", "SKU", "QTY", "Note"];

  it("une quantité fusionnée se demande, un carton fusionné se lit", () => {
    const merged = { line: 2, cells: ["C1", "MUG", "12"], merged: new Set([0, 2]) };
    const [read] = readPackingList({ headers, rows: [merged] }, layout);
    expect(Object.keys(read?.faults ?? {})).toEqual(["pieces"]);
  });

  it("saute une ligne vide dans les colonnes désignées, et refuse si toutes le sont", () => {
    const footer = { line: 9, cells: ["", " ", "", "Made in China"] };
    const rows = [{ line: 2, cells: ["C1", "MUG", "1"] }, footer];
    expect(readPackingList({ headers, rows }, layout).map(({ line }) => line)).toEqual([2]);
    expect(() => readPackingList({ headers, rows: [footer] }, layout)).toThrow(/vides/u);
  });
});
