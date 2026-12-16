import type { PackingListRecord } from "../../../domain/ports/packing-list-document.reader.js";
import { XLSX_LIMITS, tooBig } from "./xlsx-limits.js";
import { openTags } from "./xlsx-xml.js";

const RANGE_SHAPE = /^\$?([A-Z]{1,3})\$?(\d{1,7}):\$?[A-Z]{1,3}\$?(\d{1,7})$/u;
const LETTERS = 26;
const CODE_BEFORE_A = 64;

/** Une cellule fusionnée sur plusieurs lignes : le rang de sa colonne de gauche, et ses lignes. */
export interface RowMerge {
  readonly column: number;
  readonly top: number;
  readonly bottom: number;
}

/** Les fusions qui couvrent plusieurs lignes ; celles d'une seule ligne n'ont rien à recopier. */
export function rowMerges(sheetXml: string): readonly RowMerge[] {
  const max = XLSX_LIMITS.mergedRows;
  const tooMany = () => tooBig("la feuille a trop de cellules fusionnées");
  return openTags(sheetXml, "mergeCell", max, tooMany).flatMap((tag) => {
    const [, letters, top, bottom] = RANGE_SHAPE.exec(tag.get("ref") ?? "") ?? [];
    return letters === undefined || Number(bottom) <= Number(top)
      ? []
      : [{ column: columnIndex(letters), top: Number(top), bottom: Number(bottom) }];
  });
}

/**
 * Recopie la valeur d'une fusion sur chacune de ses lignes **remplies**, dans
 * sa seule colonne de gauche : l'étaler à droite écrirait sous d'autres
 * en-têtes. Une ligne vide que seule une fusion traverse le reste, donc saute.
 */
export function withMerges(
  records: readonly PackingListRecord[],
  merges: readonly RowMerge[],
): readonly PackingListRecord[] {
  const byLine = new Map(records.map((record) => [record.line, spread(record)]));
  const last = records.at(-1)?.line ?? 0;
  let covered = 0;
  for (const { column, top, bottom } of merges) {
    const end = Math.min(bottom, last);
    covered += Math.max(0, end - top);
    if (covered > XLSX_LIMITS.mergedRows) {
      throw tooBig("la feuille a trop de cellules fusionnées");
    }
    const lines = linesOf(byLine, top, end);
    const value = byLine.get(top)?.cells[column] ?? "";
    const fault = byLine.get(top)?.faults.get(column);
    if (lines.length > 1 && value !== "") {
      lines.forEach((record) => {
        copyInto(record, column, value, fault);
      });
    }
  }
  return records.map((record) => byLine.get(record.line) ?? record);
}

interface SpreadRecord {
  readonly line: number;
  readonly cells: string[];
  readonly faults: Map<number, string>;
  readonly merged: Set<number>;
}

function spread({ line, cells, faults, merged }: PackingListRecord): SpreadRecord {
  return { line, cells: [...cells], faults: new Map(faults), merged: new Set(merged) };
}

function linesOf(
  byLine: ReadonlyMap<number, SpreadRecord>,
  top: number,
  bottom: number,
): readonly SpreadRecord[] {
  const lines: SpreadRecord[] = [];
  for (let line = top; line <= bottom; line += 1) {
    const record = byLine.get(line);
    if (record !== undefined) {
      lines.push(record);
    }
  }
  return lines;
}

function copyInto(
  record: SpreadRecord,
  column: number,
  value: string,
  fault: string | undefined,
): void {
  while (record.cells.length <= column) {
    record.cells.push("");
  }
  record.cells[column] = value;
  record.merged.add(column);
  if (fault !== undefined) {
    record.faults.set(column, fault);
  }
}

function columnIndex(letters: string): number {
  return (
    [...letters].reduce(
      (index, letter) => index * LETTERS + letter.charCodeAt(0) - CODE_BEFORE_A,
      0,
    ) - 1
  );
}
