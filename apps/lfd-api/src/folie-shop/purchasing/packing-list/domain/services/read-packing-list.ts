import {
  InvalidPackingListLayoutError,
  UnreadablePackingListError,
} from "../errors/packing-list-errors.js";
import type { PackingListLayout } from "../value-objects/packing-list-layout.js";

const ROWS_MAX = 5_000;

/** Un tableau lu d'un fichier, quel que soit son format : la première ligne porte les en-têtes. */
export interface PackingListTable {
  readonly headers: readonly string[];
  readonly rows: readonly { readonly line: number; readonly cells: readonly string[] }[];
}

/** Une ligne de la liste, telle qu'écrite : rien n'y est encore vérifié. */
export interface PackingListRow {
  readonly line: number;
  readonly carton: string;
  readonly pieces: string;
  readonly code: string;
  readonly supplierReference: string;
  readonly size: string;
  readonly colour: string;
}

/** @throws {UnreadablePackingListError} ni en-têtes ni lignes, ou trop de lignes. */
export function packingListTable(
  records: readonly { readonly line: number; readonly cells: readonly string[] }[],
): PackingListTable {
  const [first, ...rows] = records;
  if (first === undefined || rows.length === 0) {
    throw new UnreadablePackingListError(
      "il lui faut une ligne d'en-têtes puis au moins une ligne d'articles.",
    );
  }
  if (rows.length > ROWS_MAX) {
    throw new UnreadablePackingListError(
      `elle a ${rows.length} lignes, et ${ROWS_MAX} au plus se lisent d'un coup. Coupez le fichier.`,
    );
  }
  return { headers: first.cells.map((cell) => cell.trim()), rows };
}

/** @throws {InvalidPackingListLayoutError} une colonne désignée manque au fichier, ou y figure deux fois. */
export function readPackingList(
  table: PackingListTable,
  layout: PackingListLayout,
): readonly PackingListRow[] {
  const { columns } = layout;
  const at = {
    carton: columnIndex(table.headers, columns.carton),
    pieces: columnIndex(table.headers, columns.pieces),
    code: columnIndex(table.headers, columns.code),
    supplierReference: columnIndex(table.headers, columns.supplierReference),
    size: columnIndex(table.headers, columns.size),
    colour: columnIndex(table.headers, columns.colour),
  };
  return table.rows.map(({ line, cells }) => {
    const cell = (index: number | null) => (index === null ? "" : (cells[index] ?? "").trim());
    return {
      line,
      carton: cell(at.carton),
      pieces: cell(at.pieces),
      code: cell(at.code),
      supplierReference: cell(at.supplierReference),
      size: cell(at.size),
      colour: cell(at.colour),
    };
  });
}

function columnIndex(headers: readonly string[], name: string | null): number | null {
  if (name === null) {
    return null;
  }
  const index = headers.indexOf(name);
  if (index === -1) {
    throw new InvalidPackingListLayoutError(
      `le fichier n'a pas de colonne « ${name} » (il a : ${headers.join(", ")}). Désignez-les de nouveau.`,
    );
  }
  if (headers.indexOf(name, index + 1) !== -1) {
    throw new InvalidPackingListLayoutError(
      `le fichier a deux colonnes « ${name} ». Renommez-en une, puis réimportez-le.`,
    );
  }
  return index;
}
