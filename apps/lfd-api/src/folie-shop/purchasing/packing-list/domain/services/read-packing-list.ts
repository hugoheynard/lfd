import {
  InvalidPackingListLayoutError,
  UnreadablePackingListError,
} from "../errors/packing-list-errors.js";
import type { PackingListRecord } from "../ports/packing-list-document.reader.js";
import type {
  PackingListColumns,
  PackingListLayout,
} from "../value-objects/packing-list-layout.js";
import { proposedHeader } from "./header-line.js";

const ROWS_MAX = 5_000;

const MERGED_PIECES =
  "Cette quantité est une cellule fusionnée sur plusieurs lignes : écrivez combien de pièces reviennent à celle-ci.";

/** Un tableau lu d'un fichier, quel que soit son format. */
export interface PackingListTable {
  readonly headers: readonly string[];
  readonly rows: readonly PackingListRecord[];
}

export interface HeadedPackingListTable extends PackingListTable {
  /** Le numéro de la ligne qui porte les en-têtes. */
  readonly headerLine: number;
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
  /** Par information, pourquoi ce que porte sa cellule n'est pas sûr. */
  readonly faults?: Readonly<Partial<Record<keyof PackingListColumns, string>>>;
}

/**
 * Les en-têtes et ce qui les suit ; les lignes au-dessus ne se lisent pas.
 *
 * @param headerLine la ligne désignée ; `null` : celle qu'on propose.
 * @param layout les colonnes attendues, qui aident à la proposer.
 * @throws {UnreadablePackingListError} ni en-têtes ni lignes, ou trop de lignes.
 */
export function packingListTable(
  records: readonly PackingListRecord[],
  headerLine: number | null = null,
  layout: PackingListLayout | null = null,
): HeadedPackingListTable {
  const header =
    headerLine === null
      ? proposedHeader(records, layout)
      : records.find(({ line }) => line === headerLine);
  if (headerLine !== null && header === undefined) {
    throw new UnreadablePackingListError(
      `la ligne ${headerLine}, désignée pour les en-têtes, est vide ou absente. Choisissez-en une autre.`,
    );
  }
  const rows = header === undefined ? [] : records.slice(records.indexOf(header) + 1);
  if (header === undefined || rows.length === 0) {
    throw new UnreadablePackingListError(
      "il lui faut une ligne d'en-têtes puis au moins une ligne d'articles.",
    );
  }
  if (rows.length > ROWS_MAX) {
    throw new UnreadablePackingListError(
      `elle a ${rows.length} lignes, et ${ROWS_MAX} au plus se lisent d'un coup. Coupez le fichier.`,
    );
  }
  return { headers: header.cells.map((cell) => cell.trim()), rows, headerLine: header.line };
}

/**
 * Les lignes, par les colonnes désignées. Une ligne où aucune d'elles n'est
 * remplie n'annonce rien et saute : une signature, une mention de bas de page.
 *
 * @throws {InvalidPackingListLayoutError} une colonne désignée manque au fichier, y figure
 * deux fois, ou aucune n'est remplie.
 */
export function readPackingList(
  table: PackingListTable,
  layout: PackingListLayout,
): readonly PackingListRow[] {
  const misfit = layoutMisfit(table.headers, layout);
  if (misfit !== null) {
    throw misfit;
  }
  const { columns } = layout;
  const at = (name: string | null) => (name === null ? -1 : table.headers.indexOf(name));
  const places: Readonly<Record<keyof PackingListColumns, number>> = {
    carton: at(columns.carton),
    pieces: at(columns.pieces),
    code: at(columns.code),
    supplierReference: at(columns.supplierReference),
    size: at(columns.size),
    colour: at(columns.colour),
  };
  const rows = table.rows.map((record) => rowOf(record, places)).filter((row) => !isBlank(row));
  if (rows.length === 0 && table.rows.length > 0) {
    throw new InvalidPackingListLayoutError(
      "elles sont vides sur toutes les lignes sous les en-têtes. Désignez-en d'autres.",
    );
  }
  return rows;
}

/** Pourquoi ces colonnes ne se trouvent pas dans ces en-têtes ; `null` : elles y sont. */
export function layoutMisfit(
  headers: readonly string[],
  { names }: PackingListLayout,
): InvalidPackingListLayoutError | null {
  for (const name of names) {
    const index = headers.indexOf(name);
    if (index === -1) {
      return new InvalidPackingListLayoutError(
        `le fichier n'a pas de colonne « ${name} » (il a : ${headers.join(", ")}). Désignez-les de nouveau.`,
      );
    }
    if (headers.indexOf(name, index + 1) !== -1) {
      return new InvalidPackingListLayoutError(
        `le fichier a deux colonnes « ${name} ». Renommez-en une, puis réimportez-le.`,
      );
    }
  }
  return null;
}

function rowOf(
  { line, cells, faults, merged }: PackingListRecord,
  places: Readonly<Record<keyof PackingListColumns, number>>,
): PackingListRow {
  const cell = (index: number) => (cells[index] ?? "").trim();
  const row = {
    line,
    carton: cell(places.carton),
    pieces: cell(places.pieces),
    code: cell(places.code),
    supplierReference: cell(places.supplierReference),
    size: cell(places.size),
    colour: cell(places.colour),
  };
  const found = Object.entries(places).flatMap(([field, index]) => {
    const fault = faults?.get(index);
    return fault === undefined ? [] : [[field, fault] as const];
  });
  if (merged?.has(places.pieces) === true) {
    found.push(["pieces", MERGED_PIECES]);
  }
  return found.length === 0 ? row : { ...row, faults: Object.fromEntries(found) };
}

function isBlank({
  carton,
  pieces,
  code,
  supplierReference,
  size,
  colour,
}: PackingListRow): boolean {
  return [carton, pieces, code, supplierReference, size, colour].every((cell) => cell === "");
}
