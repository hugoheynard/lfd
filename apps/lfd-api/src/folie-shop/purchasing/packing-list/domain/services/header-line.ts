import type { PackingListRecord } from "../ports/packing-list-document.reader.js";
import type { PackingListLayout } from "../value-objects/packing-list-layout.js";

/** Au-delà, ce n'est plus un en-tête sous un logo et une adresse. */
const SEARCHED_LINES = 30;
const CHOICE_MAX_LENGTH = 120;
const NUMBER_SHAPE = /^[\d\s.,-]+$/u;

/** Une ligne qui pourrait porter les en-têtes, et ce qu'on y lit. */
export interface HeaderLineChoice {
  readonly line: number;
  readonly text: string;
}

/** Les premières lignes remplies du fichier, pour que la personne désigne celle des en-têtes. */
export function headerLineChoices(
  records: readonly PackingListRecord[],
): readonly HeaderLineChoice[] {
  return candidates(records).map(({ line, cells }) => ({
    line,
    text: cells
      .map((cell) => cell.trim())
      .filter((cell) => cell !== "")
      .join(" · ")
      .slice(0, CHOICE_MAX_LENGTH),
  }));
}

/**
 * La ligne d'en-têtes qu'on propose : la première qui a toutes les colonnes
 * attendues ; à défaut, la première qui porte le plus de textes. Une ligne
 * d'articles a des nombres là où ses en-têtes ont des mots.
 */
export function proposedHeader(
  records: readonly PackingListRecord[],
  layout: PackingListLayout | null,
): PackingListRecord | undefined {
  const lines = candidates(records);
  const expected = layout?.names ?? [];
  const known = lines.find(({ cells }) => {
    const names = new Set(cells.map((cell) => cell.trim()));
    return expected.length > 0 && expected.every((name) => names.has(name));
  });
  const most = Math.max(...lines.map(textCount));
  return known ?? lines.find((record) => textCount(record) === most);
}

/** La dernière ligne remplie n'a rien sous elle : elle ne porte pas d'en-têtes. */
function candidates(records: readonly PackingListRecord[]): readonly PackingListRecord[] {
  return records.slice(0, Math.min(SEARCHED_LINES, records.length - 1));
}

function textCount({ cells }: PackingListRecord): number {
  return cells.filter((cell) => cell.trim() !== "" && !NUMBER_SHAPE.test(cell)).length;
}
