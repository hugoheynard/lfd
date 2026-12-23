import {
  UnbalancedLedgerDocumentError,
  UnknownVatRateInLedgerError,
} from "../../errors/ledger-export-errors.js";
import {
  documentEntries,
  ledgerEntries,
  type LedgerDocument,
  type LedgerLine,
} from "../ledger-entries.js";

const BUYER = "JACQUES CHIRAC SAS";

function document(overrides: Partial<LedgerDocument> = {}): LedgerDocument {
  return {
    kind: "invoice",
    number: "FA-LFC-2026-000123",
    issuedOn: "2026-12-02",
    customerAccount: "CJACQUESCHIRAC",
    label: BUYER,
    channel: "virement",
    totalHtCents: 10_000,
    totalVatCents: 2_000,
    totalTtcCents: 12_000,
    categories: [{ ratePercent: 20, taxableBaseCents: 10_000, vatCents: 2_000 }],
    salesAccounts: [
      { ratePercent: 20, account: "701400" },
      { ratePercent: 10, account: "701401" },
      { ratePercent: 5.5, account: "701402" },
    ],
    ...overrides,
  };
}

/** Compte, débit, crédit : ce que le cabinet lit. */
function legs(
  lines: readonly LedgerLine[],
): readonly (readonly [string, number | null, number | null])[] {
  return lines.map((line) => [line.account, line.debitCents, line.creditCents]);
}

describe("ledgerEntries — une pièce devient une écriture VE3", () => {
  it("écrit une facture : client au débit TTC, produit et TVA au crédit", () => {
    const lines = documentEntries(document());

    expect(legs(lines)).toEqual([
      ["CJACQUESCHIRAC", 12_000, null],
      ["701400", null, 10_000],
      ["445700", null, 2_000],
    ]);
    expect(lines.every((line) => line.journal === "VE3" && line.label === BUYER)).toBe(true);
    expect(lines.every((line) => line.channel === "virement")).toBe(true);
    expect(lines.every((line) => line.documentNumber === "FA-LFC-2026-000123")).toBe(true);
  });

  it("inverse débit et crédit pour un avoir, sans changer de signe", () => {
    const lines = documentEntries(document({ kind: "credit_note", number: "AV-LFC-2026-000004" }));

    expect(legs(lines)).toEqual([
      ["CJACQUESCHIRAC", null, 12_000],
      ["701400", 10_000, null],
      ["445700", 2_000, null],
    ]);
  });

  it("écrit un avoir de remboursement proratisé tel que la pièce le porte", () => {
    const lines = documentEntries(
      document({
        kind: "credit_note",
        totalHtCents: 3_336,
        totalVatCents: 250,
        totalTtcCents: 3_586,
        categories: [
          { ratePercent: 5.5, taxableBaseCents: 1_818, vatCents: 100 },
          { ratePercent: 10, taxableBaseCents: 1_518, vatCents: 150 },
        ],
      }),
    );

    expect(legs(lines)).toEqual([
      ["CJACQUESCHIRAC", null, 3_586],
      ["701402", 1_818, null],
      ["701401", 1_518, null],
      ["445702", 100, null],
      ["445701", 150, null],
    ]);
  });

  it("ventile trois taux sur leurs comptes, livraison incluse dans la base de son taux", () => {
    // 20 € de livraison à 20 % sont déjà dans la base de 120 € : aucun compte à part.
    const lines = documentEntries(
      document({
        totalHtCents: 12_000 + 5_000 + 2_000,
        totalVatCents: 2_400 + 500 + 110,
        totalTtcCents: 19_000 + 3_010,
        categories: [
          { ratePercent: 20, taxableBaseCents: 12_000, vatCents: 2_400 },
          { ratePercent: 10, taxableBaseCents: 5_000, vatCents: 500 },
          { ratePercent: 5.5, taxableBaseCents: 2_000, vatCents: 110 },
        ],
      }),
    );

    expect(legs(lines)).toEqual([
      ["CJACQUESCHIRAC", 22_010, null],
      ["701400", null, 12_000],
      ["701401", null, 5_000],
      ["701402", null, 2_000],
      ["445700", null, 2_400],
      ["445701", null, 500],
      ["445702", null, 110],
    ]);
  });

  it("n'écrit pas la ligne d'un taux à base nulle", () => {
    const lines = documentEntries(
      document({
        categories: [
          { ratePercent: 20, taxableBaseCents: 10_000, vatCents: 2_000 },
          { ratePercent: 5.5, taxableBaseCents: 0, vatCents: 0 },
        ],
      }),
    );

    expect(legs(lines).map(([account]) => account)).toEqual(["CJACQUESCHIRAC", "701400", "445700"]);
  });

  it("écrit la seule ligne client à 0,00 au débit pour une pièce à 0 €", () => {
    const lines = documentEntries(
      document({
        totalHtCents: 0,
        totalVatCents: 0,
        totalTtcCents: 0,
        categories: [{ ratePercent: 20, taxableBaseCents: 0, vatCents: 0 }],
      }),
    );

    expect(legs(lines)).toEqual([["CJACQUESCHIRAC", 0, null]]);
  });

  it("refuse tout l'export sur un taux sans compte, en nommant la pièce et le taux", () => {
    const unknown = document({
      number: "FA-LFC-2026-000200",
      categories: [{ ratePercent: 2.1, taxableBaseCents: 10_000, vatCents: 2_000 }],
    });

    const run = (): unknown => ledgerEntries([document(), unknown]);

    expect(run).toThrow(UnknownVatRateInLedgerError);
    expect(run).toThrow(/FA-LFC-2026-000200.*2,1 %/u);
  });

  it("refuse une pièce dont le HT par taux ne retombe pas sur le HT de la pièce", () => {
    const run = (): unknown =>
      ledgerEntries([document({ number: "FA-X-1", totalHtCents: 9_999, totalTtcCents: 11_999 })]);

    expect(run).toThrow(UnbalancedLedgerDocumentError);
    expect(run).toThrow(/FA-X-1/u);
  });

  it("refuse une pièce dont la TVA par taux ne retombe pas sur la TVA de la pièce", () => {
    expect(() =>
      documentEntries(document({ totalVatCents: 2_001, totalTtcCents: 12_001 })),
    ).toThrow(UnbalancedLedgerDocumentError);
  });

  it("refuse une pièce dont HT + TVA ≠ TTC", () => {
    expect(() => documentEntries(document({ totalTtcCents: 12_001 }))).toThrow(
      UnbalancedLedgerDocumentError,
    );
  });

  it("refuse un montant négatif ou non entier", () => {
    expect(() => documentEntries(document({ totalTtcCents: 12_000.5 }))).toThrow(
      UnbalancedLedgerDocumentError,
    );
    expect(() =>
      documentEntries(
        document({
          totalHtCents: -10_000,
          totalVatCents: -2_000,
          totalTtcCents: -12_000,
          categories: [{ ratePercent: 20, taxableBaseCents: -10_000, vatCents: -2_000 }],
        }),
      ),
    ).toThrow(UnbalancedLedgerDocumentError);
  });

  it("garde l'ordre des pièces reçues", () => {
    const lines = ledgerEntries([document({ number: "A" }), document({ number: "B" })]);

    expect([...new Set(lines.map((line) => line.documentNumber))]).toEqual(["A", "B"]);
  });
});
