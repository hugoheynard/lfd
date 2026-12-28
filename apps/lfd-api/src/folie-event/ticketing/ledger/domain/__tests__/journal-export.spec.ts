import { JournalExport, type JournalExportDraft } from "../journal-export.js";
import { NothingToJournalError } from "../ledger-errors.js";

const draft = (overrides: Partial<JournalExportDraft> = {}): JournalExportDraft => ({
  id: "exp_1",
  year: 2027,
  rank: 3,
  legalEntityId: "le_arcs",
  entityName: "Arcs",
  journalCode: "VEFE",
  createdAt: new Date(0),
  createdByStaffId: "staff_1",
  pieces: [
    { invoiceId: "inv_1", number: "FE-000001", signedTtcCents: 12_000 },
    { invoiceId: "inv_2", number: "FE-000002", signedTtcCents: -2_000 },
  ],
  purchaseAccounts: [],
  csv: "",
  ...overrides,
});

describe("JournalExport — un fichier figé", () => {
  it("se nomme par son journal, son année, son rang sur quatre chiffres, sa première et sa dernière pièce", () => {
    expect(JournalExport.generate(draft()).toState()).toMatchObject({
      reference: "VEFE-2027-0003",
      fileName: "VEFE-2027-0003_FE-000001_FE-000002.csv",
      netTtcCents: 10_000,
    });
  });

  it("refuse un fichier vide", () => {
    expect(() => JournalExport.generate(draft({ pieces: [] }))).toThrow(NothingToJournalError);
  });
});
