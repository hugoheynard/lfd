import {
  InvalidPackingListLayoutError,
  UnreadablePackingListError,
} from "../../errors/packing-list-errors.js";
import { PackingListLayout } from "../../value-objects/packing-list-layout.js";
import { packingListTable, readPackingList } from "../read-packing-list.js";

const LAYOUT = PackingListLayout.of({
  carton: "CTN",
  pieces: "QTY",
  code: "SKU",
  supplierReference: null,
  size: null,
  colour: null,
});
const HEADERS = { line: 1, cells: [" CTN", "SKU", "QTY "] };

describe("readPackingList", () => {
  it("lit les colonnes désignées, une cellule absente étant vide", () => {
    const table = packingListTable([HEADERS, { line: 4, cells: ["C1", " MUG "] }]);
    expect(readPackingList(table, LAYOUT)).toEqual([
      {
        line: 4,
        carton: "C1",
        code: "MUG",
        pieces: "",
        supplierReference: "",
        size: "",
        colour: "",
      },
    ]);
  });

  it("refuse un fichier sans ligne d'articles, ou qui en a trop", () => {
    expect(() => packingListTable([])).toThrow(UnreadablePackingListError);
    expect(() => packingListTable([HEADERS])).toThrow(UnreadablePackingListError);
    const rows = Array.from({ length: 5001 }, (_, index) => ({ line: index + 2, cells: ["C"] }));
    expect(() => packingListTable([HEADERS, ...rows])).toThrow(UnreadablePackingListError);
  });

  it("refuse une colonne absente, et une colonne en double", () => {
    const read = (cells: readonly string[]) => () =>
      readPackingList({ headers: cells, rows: [] }, LAYOUT);
    expect(read(["CTN", "SKU"])).toThrow(InvalidPackingListLayoutError);
    expect(read(["CTN", "SKU", "QTY", "QTY"])).toThrow(InvalidPackingListLayoutError);
  });
});
