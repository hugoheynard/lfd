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

describe("readPackingList : les frontières", () => {
  const rowsOf = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ line: index + 2, cells: ["C1", "MUG", "1"] }));

  it("lit 5 000 lignes, en refuse 5 001", () => {
    expect(packingListTable([HEADERS, ...rowsOf(5_000)]).rows).toHaveLength(5_000);
    expect(() => packingListTable([HEADERS, ...rowsOf(5_001)])).toThrow(UnreadablePackingListError);
  });

  it("garde le numéro de ligne du fichier, pas le rang dans le tableau", () => {
    const table = packingListTable([
      HEADERS,
      { line: 5, cells: ["C1", "MUG", "1"] },
      { line: 9, cells: ["C2", "TEE", "2"] },
    ]);
    expect(readPackingList(table, LAYOUT).map(({ line }) => line)).toEqual([5, 9]);
  });

  it("n'en veut pas à un en-tête en double que la lecture ne désigne pas", () => {
    const table = packingListTable([
      { line: 1, cells: ["CTN", "SKU", "QTY", "Note", "Note"] },
      { line: 2, cells: ["C1", "MUG", "3", "a", "b"] },
    ]);
    expect(readPackingList(table, LAYOUT)).toMatchObject([
      { carton: "C1", code: "MUG", pieces: "3" },
    ]);
  });

  it("une cellule en trop à droite n'est pas lue, une colonne désignée sans valeur reste vide", () => {
    const table = packingListTable([HEADERS, { line: 2, cells: ["C1", "", "4", "bavure"] }]);
    expect(readPackingList(table, LAYOUT)).toMatchObject([{ carton: "C1", code: "", pieces: "4" }]);
  });

  it("distingue deux en-têtes qui ne diffèrent que par la casse", () => {
    const table = packingListTable([
      { line: 1, cells: ["ctn", "SKU", "QTY"] },
      { line: 2, cells: ["C1", "MUG", "3"] },
    ]);
    expect(() => readPackingList(table, LAYOUT)).toThrow(InvalidPackingListLayoutError);
  });
});
