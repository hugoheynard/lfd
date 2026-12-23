import { CSV_BOM, CSV_SEPARATOR, csvEuros, csvQuoted } from "../../../../platform/csv/csv-cells.js";
import { LedgerDayUnreadableError } from "./ledger-errors.js";
import type { JournalLine } from "./journal-piece.js";

/**
 * L'en-tête du format du cabinet, huit colonnes
 * (`documentation/comptabilite/facturation/export-comptable-ve3.md`).
 */
export const JOURNAL_CSV_HEADERS = [
  "Journal",
  "Date",
  "N° pièce",
  "Compte",
  "Libellé écriture",
  "Débit",
  "Crédit",
  "Canal",
] as const;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/u;

/**
 * **Le journal des ventes de la billetterie en CSV** : `;`, virgule
 * décimale, UTF-8 avec BOM, CRLF — la forme du journal du commerce, sans son
 * code : deux journaux qui divergeront se dupliquent. Le fichier recopie les
 * lignes, il ne calcule rien.
 */
export function journalCsv(lines: readonly JournalLine[]): string {
  const rows = [JOURNAL_CSV_HEADERS.map(csvQuoted).join(CSV_SEPARATOR), ...lines.map(lineRow)];
  return CSV_BOM + rows.join("\r\n") + "\r\n";
}

function lineRow(line: JournalLine): string {
  return [
    csvQuoted(line.journal),
    csvQuoted(frenchDay(line)),
    csvQuoted(line.documentNumber),
    csvQuoted(line.account),
    csvQuoted(line.label),
    line.debitCents === null ? "" : csvEuros(line.debitCents),
    line.creditCents === null ? "" : csvEuros(line.creditCents),
    csvQuoted(line.channel),
  ].join(CSV_SEPARATOR);
}

/** `2026-12-02` → `02/12/2026`. @throws {LedgerDayUnreadableError} */
function frenchDay(line: JournalLine): string {
  const [, year, month, day] = ISO_DAY.exec(line.issuedOn) ?? [];
  if (year === undefined || month === undefined || day === undefined) {
    throw new LedgerDayUnreadableError(line.documentNumber, line.issuedOn);
  }
  return `${day}/${month}/${year}`;
}
