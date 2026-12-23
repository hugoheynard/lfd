import type { JournalPiece } from "../journal-piece.js";
import type { LedgerSettingsDraft } from "../ledger-settings.js";

/** Les réglages d'une société, tels que l'équipe les pose. */
export const SETTINGS: LedgerSettingsDraft = {
  journalCode: "VEFE",
  personAccount: "FEPART",
  businessAccount: "FEPRO",
  salesAccounts: [
    { ratePercent: 20, account: "706100" },
    { ratePercent: 5.5, account: "706055" },
  ],
  vatAccounts: [
    { ratePercent: 20, account: "445720" },
    { ratePercent: 5.5, account: "445705" },
  ],
};

/** Une facture de billets à 20 %, à une particulière. */
export function journalPiece(overrides: Partial<JournalPiece> = {}): JournalPiece {
  return {
    invoiceId: "inv_1",
    purchaseId: "pur_1",
    kind: "invoice",
    number: "FE-ARC-000001",
    issuedOn: "2026-12-02",
    buyerName: "Ana Lopez",
    buyerKind: "person",
    buyerSiren: null,
    means: "card_paid",
    totalHtCents: 10_000,
    totalVatCents: 2_000,
    totalTtcCents: 12_000,
    vatShares: [{ ratePercent: 20, taxableBaseCents: 10_000, vatCents: 2_000 }],
    ...overrides,
  };
}
