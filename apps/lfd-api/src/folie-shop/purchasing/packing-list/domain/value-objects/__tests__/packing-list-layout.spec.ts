import { InvalidPackingListLayoutError } from "../../errors/packing-list-errors.js";
import { PackingListLayout, type PackingListColumns } from "../packing-list-layout.js";

const COLUMNS: PackingListColumns = {
  carton: "CTN",
  pieces: "QTY",
  code: " SKU ",
  supplierReference: "",
  size: null,
  colour: null,
};

describe("PackingListLayout", () => {
  it("nettoie les noms, et un nom vide ne désigne rien", () => {
    expect(PackingListLayout.of(COLUMNS).columns).toMatchObject({
      code: "SKU",
      supplierReference: null,
    });
  });

  it.each([
    ["sans carton", { carton: " " }],
    ["sans pièces", { pieces: "" }],
    ["sans rien qui désigne l'article", { code: null }],
    ["une colonne deux fois", { code: "QTY" }],
  ])("refuse %s", (_case, columns) => {
    expect(() => PackingListLayout.of({ ...COLUMNS, ...columns })).toThrow(
      InvalidPackingListLayoutError,
    );
  });
});
