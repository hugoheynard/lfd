import { journalWriting, type JournalAccounts } from "../journal-entries.js";
import { journalPiece, SETTINGS } from "./ledger-fixtures.js";

const ACCOUNTS: JournalAccounts = {
  ...SETTINGS,
  customerAccount: "FEPART",
  channel: "folie-stripe",
};

describe("journalWriting — l'écriture d'une pièce", () => {
  it("une facture : le client au débit TTC, vente et TVA au crédit par taux", () => {
    expect(journalWriting(journalPiece(), ACCOUNTS, "Arcs")).toEqual({
      lines: [
        expect.objectContaining({
          journal: "VEFE",
          account: "FEPART",
          debitCents: 12_000,
          creditCents: null,
        }),
        expect.objectContaining({ account: "706100", debitCents: null, creditCents: 10_000 }),
        expect.objectContaining({ account: "445720", debitCents: null, creditCents: 2_000 }),
      ],
    });
  });

  it("porte le même canal sur toutes ses lignes", () => {
    const writing = journalWriting(journalPiece(), ACCOUNTS, "Arcs");
    const lines = "lines" in writing ? writing.lines : [];
    expect(lines.map(({ channel }) => channel)).toEqual(Array(3).fill("folie-stripe"));
  });

  it("un avoir inverse le sens, les montants restent positifs", () => {
    const writing = journalWriting(journalPiece({ kind: "credit_note" }), ACCOUNTS, "Arcs");
    expect(writing).toEqual({
      lines: [
        expect.objectContaining({ account: "FEPART", debitCents: null, creditCents: 12_000 }),
        expect.objectContaining({ account: "706100", debitCents: 10_000, creditCents: null }),
        expect.objectContaining({ account: "445720", debitCents: 2_000, creditCents: null }),
      ],
    });
  });

  it("une pièce à 0 € garde sa ligne client, sans vente ni TVA", () => {
    const free = journalPiece({
      totalHtCents: 0,
      totalVatCents: 0,
      totalTtcCents: 0,
      vatShares: [{ ratePercent: 20, taxableBaseCents: 0, vatCents: 0 }],
    });
    expect(journalWriting(free, ACCOUNTS, "Arcs")).toEqual({
      lines: [expect.objectContaining({ account: "FEPART", debitCents: 0 })],
    });
  });

  it("retient un taux sans compte, en nommant le réglage à poser", () => {
    const at10 = journalPiece({
      vatShares: [{ ratePercent: 10, taxableBaseCents: 10_000, vatCents: 2_000 }],
    });
    expect(journalWriting(at10, ACCOUNTS, "Arcs")).toEqual({
      reasons: [
        "Réglez le compte de vente à 10 % dans les réglages du journal de Arcs.",
        "Réglez le compte de TVA à 10 % dans les réglages du journal de Arcs.",
      ],
    });
  });

  it("compare les taux en centièmes : 5.5 trouve son compte", () => {
    const at55 = journalPiece({
      totalHtCents: 1_000,
      totalVatCents: 55,
      totalTtcCents: 1_055,
      vatShares: [{ ratePercent: 5.5, taxableBaseCents: 1_000, vatCents: 55 }],
    });
    expect(journalWriting(at55, ACCOUNTS, "Arcs")).toEqual({
      lines: [
        expect.objectContaining({ account: "FEPART" }),
        expect.objectContaining({ account: "706055" }),
        expect.objectContaining({ account: "445705" }),
      ],
    });
  });

  it("retient une pièce déséquilibrée (HT + TVA ≠ TTC)", () => {
    const writing = journalWriting(journalPiece({ totalTtcCents: 12_001 }), ACCOUNTS, "Arcs");
    expect(writing).toEqual({ reasons: [expect.stringContaining("ne s'équilibre pas")] });
  });
});
