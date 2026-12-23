import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { CSV_BOM } from "../../../../../platform/csv/csv-cells.js";
import { JOURNAL_CSV_HEADERS, journalCsv } from "../journal-csv.js";
import { LedgerDayUnreadableError } from "../ledger-errors.js";

const FORMAT_DOC = fileURLToPath(
  new URL(
    "../../../../../../../../documentation/comptabilite/facturation/export-comptable-ve3.md",
    import.meta.url,
  ),
);

const LINE = {
  journal: "VEFE",
  issuedOn: "2026-12-02",
  documentNumber: "FE-ARC-000001",
  account: "FEPART",
  label: "Ana Lopez",
  debitCents: 12_050,
  creditCents: null,
  channel: "folie-stripe",
};

describe("journalCsv — le format du cabinet", () => {
  it("garde l'en-tête de huit colonnes décidé avec le cabinet", () => {
    const doc = readFileSync(FORMAT_DOC, "utf8");
    expect(doc).toContain(`\`${JOURNAL_CSV_HEADERS.join(";")}\``);
  });

  it("écrit `;`, BOM, CRLF, jour français et virgule décimale", () => {
    const csv = journalCsv([LINE]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv.slice(CSV_BOM.length).split("\r\n")[1]).toBe(
      '"VEFE";"02/12/2026";"FE-ARC-000001";"FEPART";"Ana Lopez";120,50;;"folie-stripe"',
    );
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("refuse un jour illisible plutôt que d'en inventer un", () => {
    expect(() => journalCsv([{ ...LINE, issuedOn: "02/12/2026" }])).toThrow(
      LedgerDayUnreadableError,
    );
  });
});
