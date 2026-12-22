import { CSV_BOM } from "../../../../../platform/csv/csv-cells.js";
import { InvalidLedgerDayError } from "../../errors/ledger-export-errors.js";
import { ledgerCsv } from "../ledger-csv.js";
import type { LedgerLine } from "../ledger-entries.js";

const HEADER = '"Journal";"Date";"N° pièce";"Compte";"Libellé écriture";"Débit";"Crédit";"Canal"';

function line(overrides: Partial<LedgerLine> = {}): LedgerLine {
  return {
    journal: "VE3",
    issuedOn: "2026-12-02",
    documentNumber: "FA-LFC-2026-000123",
    account: "CJACQUESCHIRAC",
    label: "JACQUES CHIRAC SAS",
    debitCents: 12_000,
    creditCents: null,
    channel: "virement",
    ...overrides,
  };
}

describe("ledgerCsv — le journal VE3 au format du cabinet", () => {
  it("rend l'en-tête seul pour un mois sans pièce, avec BOM et CRLF", () => {
    expect(ledgerCsv([])).toBe(`${CSV_BOM}${HEADER}\r\n`);
  });

  it("écrit la date en JJ/MM/AAAA, les euros à la virgule, la colonne vide du côté non mouvementé", () => {
    const csv = ledgerCsv([
      line(),
      line({ account: "701400", debitCents: null, creditCents: 10_000 }),
    ]);

    expect(csv.split("\r\n").slice(1, 3)).toEqual([
      '"VE3";"02/12/2026";"FA-LFC-2026-000123";"CJACQUESCHIRAC";"JACQUES CHIRAC SAS";120,00;;"virement"',
      '"VE3";"02/12/2026";"FA-LFC-2026-000123";"701400";"JACQUES CHIRAC SAS";;100,00;"virement"',
    ]);
  });

  it("écrit 0,00 au débit de la ligne client d'une pièce à 0 €", () => {
    expect(ledgerCsv([line({ debitCents: 0 })])).toContain(
      '"JACQUES CHIRAC SAS";0,00;;"virement"\r\n',
    );
  });

  it("cite une raison sociale qui contient un point-virgule et neutralise une formule", () => {
    const csv = ledgerCsv([line({ label: '=CAFÉ; « LE » "BON"' })]);

    expect(csv).toContain(`"'=CAFÉ; « LE » ""BON"""`);
  });

  it("refuse un jour d'émission mal formé plutôt que de l'inventer", () => {
    expect(() => ledgerCsv([line({ issuedOn: "02/12/2026" })])).toThrow(InvalidLedgerDayError);
  });
});
