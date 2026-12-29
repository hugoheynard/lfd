import type { LedgerPiece } from "../../../../invoicing/channels/readings/index.js";
import {
  AccountingActivity,
  BTOB_SALES_ACTIVITY_ID,
  UNCLASSIFIED_ACTIVITY_ID,
} from "../../manual-invoicing/domain/entities/accounting-activity.js";
import { triageLedgerPieces, type LedgerExportFacts } from "../ledger-export-documents.js";

function piece(id: string): LedgerPiece {
  return {
    id,
    number: `FA-${id}`,
    type: "380",
    issuedOn: "2026-12-29",
    payerCompanyId: "client",
    buyerName: "Café du Port",
    buyerKind: "company",
    buyerSiren: "303265045",
    totalHtCents: 10_000,
    totalVatCents: 550,
    totalTtcCents: 10_550,
    vatShares: [{ rate: 5.5, taxableBaseCents: 10_000, vatCents: 550 }],
    settlement: { means: "bank_transfer", invoiceId: id },
  };
}

const FACTS: LedgerExportFacts = {
  entityName: "La Folie Coffee",
  codes: new Map([["client", "CCAFEDUPORT"]]),
  sundryPayers: new Set(),
  sundryCode: null,
  pieceActivities: new Map([["libre", UNCLASSIFIED_ACTIVITY_ID]]),
  activities: new Map([
    [
      BTOB_SALES_ACTIVITY_ID,
      AccountingActivity.restore({
        id: BTOB_SALES_ACTIVITY_ID,
        name: "BTOB - ventes PF",
        accounts: [{ ratePercent: 5.5, effectiveFrom: "2000-01-01", account: "701402" }],
      }),
    ],
  ]),
  cardAccounts: new Map(),
};

describe("une facture libre sans activité, dans l'export comptable", () => {
  it("est retenue seule, nommée, et ne prend jamais le compte des commandes", () => {
    const { ready, blocked } = triageLedgerPieces([piece("bons"), piece("libre")], FACTS);

    expect(ready.map((one) => one.piece.id)).toEqual(["bons"]);
    expect(blocked.map((one) => [one.piece.id, one.reason.code])).toEqual([
      ["libre", "accounting.ledger_export.piece_unclassified"],
    ]);
    expect(blocked[0]?.reason.message).toContain("FA-libre");
  });

  /** Un code manquant arrête l'export entier : cette pièce ne partirait pas même avec lui. */
  it("n'exige pas le code du client, qui arrêterait tout l'export", () => {
    const { blocked } = triageLedgerPieces([piece("libre")], { ...FACTS, codes: new Map() });
    expect(blocked[0]?.reason.code).toBe("accounting.ledger_export.piece_unclassified");
  });
});
