import { PackingListLayout } from "../../value-objects/packing-list-layout.js";
import { headerLineChoices, proposedHeader } from "../header-line.js";
import { packingListTable } from "../read-packing-list.js";

const record = (line: number, ...cells: readonly string[]) => ({ line, cells });
const RECORDS = [
  record(1, "Ningbo Textile Co."),
  record(2, "Ship to:", "Lyon"),
  record(5, " CTN ", "SKU", "", "QTY"),
  record(6, "C1", "MUG", "", "12"),
  record(7, "C2", "TEE", "noir", "8"),
];
const LAYOUT = PackingListLayout.of({
  carton: "Ship to:",
  pieces: "Lyon",
  code: null,
  supplierReference: "Lyon 2",
  size: null,
  colour: null,
});

describe("La ligne d'en-têtes", () => {
  it("propose la ligne qui porte le plus de textes, sous le logo et l'adresse", () => {
    expect(packingListTable(RECORDS)).toMatchObject({
      headerLine: 5,
      headers: ["CTN", "SKU", "", "QTY"],
    });
  });

  it("préfère celle qui a toutes les colonnes retenues, et elles seules la désignent", () => {
    const records = [record(2, "Ship to:", "Lyon", "Lyon 2"), ...RECORDS.slice(2)];
    expect(proposedHeader([...records, record(9, "a", "b", "c", "d")], LAYOUT)?.line).toBe(2);
    expect(proposedHeader(RECORDS, LAYOUT)?.line).toBe(5);
  });

  it("lit la ligne désignée, et refuse une ligne vide ou la dernière", () => {
    expect(packingListTable(RECORDS, 2).rows).toHaveLength(3);
    expect(() => packingListTable(RECORDS, 3)).toThrow(/ligne 3/u);
    expect(() => packingListTable(RECORDS, 7)).toThrow(/au moins une ligne/u);
  });

  it("donne à choisir les lignes remplies, sauf la dernière", () => {
    expect(headerLineChoices(RECORDS)).toEqual([
      { line: 1, text: "Ningbo Textile Co." },
      { line: 2, text: "Ship to: · Lyon" },
      { line: 5, text: "CTN · SKU · QTY" },
      { line: 6, text: "C1 · MUG · 12" },
    ]);
  });
});
