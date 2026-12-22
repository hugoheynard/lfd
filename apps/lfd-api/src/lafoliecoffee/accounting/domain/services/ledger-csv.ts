import { CSV_BOM, CSV_SEPARATOR, csvEuros, csvQuoted } from "../../../../platform/csv/csv-cells.js";
import { InvalidLedgerDayError } from "../errors/ledger-export-errors.js";
import type { LedgerLine } from "./ledger-entries.js";

/** L'en-tête du format du cabinet, huit colonnes. */
export const LEDGER_CSV_HEADERS = [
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
 * Le journal VE3 en CSV : `;`, virgule décimale, UTF-8 avec BOM, CRLF —
 * les mêmes cellules que les autres CSV du service. Aucune ligne rend
 * l'en-tête seul. Le fichier recopie les lignes, il ne calcule rien.
 */
export function ledgerCsv(lines: readonly LedgerLine[]): string {
  const rows = [LEDGER_CSV_HEADERS.map(csvQuoted).join(CSV_SEPARATOR), ...lines.map(lineRow)];
  return CSV_BOM + rows.join("\r\n") + "\r\n";
}

function lineRow(line: LedgerLine): string {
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

/**
 * `2026-12-02` → `02/12/2026`.
 *
 * @throws {InvalidLedgerDayError} un jour mal formé : la date ne s'invente pas.
 */
function frenchDay(line: LedgerLine): string {
  const match = ISO_DAY.exec(line.issuedOn);
  const [, year, month, day] = match ?? [];
  if (year === undefined || month === undefined || day === undefined) {
    throw new InvalidLedgerDayError(line.documentNumber, line.issuedOn);
  }
  return `${day}/${month}/${year}`;
}
