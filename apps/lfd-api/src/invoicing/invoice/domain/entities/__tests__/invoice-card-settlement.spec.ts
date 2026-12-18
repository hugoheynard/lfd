import { InvalidInvoiceCardSettlementError } from "../../errors/invoice-card-settlement-errors.js";
import { InvoiceCardSettlement } from "../invoice-card-settlement.js";

/**
 * **Le règlement d'une facture par carte** : l'encaissé tel quel, un écart
 * dit et jamais corrigé, un remboursé borné par l'encaissé. Les instants ne
 * sont comparés qu'à eux-mêmes.
 */

const AT = new Date("2026-10-20T10:00:00.000Z");

function recorded(amountCents = 12_000): InvoiceCardSettlement {
  return InvoiceCardSettlement.record({
    invoiceId: "inv_1",
    cardPaymentId: "cp_1",
    amountCents,
    settledAt: AT,
  });
}

describe("InvoiceCardSettlement", () => {
  it("range l'encaissé, sans remboursé, et se relit à l'identique", () => {
    const settlement = recorded();

    expect(settlement.toState()).toEqual({
      invoiceId: "inv_1",
      cardPaymentId: "cp_1",
      amountCents: 12_000,
      refundedCents: 0,
      settledAt: AT,
    });
    expect(InvoiceCardSettlement.restore(settlement.toState()).toState()).toEqual(
      settlement.toState(),
    );
  });

  it("refuse un montant nul, négatif ou fractionnaire, et un paiement sans nom", () => {
    for (const amountCents of [0, -1, 1.5]) {
      expect(() => recorded(amountCents)).toThrow(InvalidInvoiceCardSettlementError);
    }
    expect(() =>
      InvoiceCardSettlement.record({
        invoiceId: "inv_1",
        cardPaymentId: " ",
        amountCents: 1,
        settledAt: AT,
      }),
    ).toThrow(InvalidInvoiceCardSettlementError);
  });

  it("reconnaît le paiement qui la règle", () => {
    expect(recorded().isSettledBy("cp_1")).toBe(true);
    expect(recorded().isSettledBy("cp_2")).toBe(false);
  });

  it("dit l'écart avec le reste dû : exact, trop-perçu, ou en partie", () => {
    const settlement = recorded(12_000);

    expect(settlement.verdictAgainst(12_000)).toEqual({ kind: "exact" });
    expect(settlement.verdictAgainst(10_000)).toEqual({ kind: "overpaid", excessCents: 2_000 });
    expect(settlement.verdictAgainst(12_500)).toEqual({ kind: "underpaid", shortCents: 500 });
  });

  it("inscrit le remboursé, et dit s'il a changé", () => {
    const settlement = recorded(12_000);

    expect(settlement.noteRefunded(2_000)).toBe(true);
    expect(settlement.noteRefunded(2_000)).toBe(false);
    expect(settlement.toState().refundedCents).toBe(2_000);
  });

  it("refuse un remboursé négatif ou au-delà de l'encaissé, à l'inscription comme à la relecture", () => {
    expect(() => recorded(12_000).noteRefunded(12_001)).toThrow(InvalidInvoiceCardSettlementError);
    expect(() => recorded(12_000).noteRefunded(-1)).toThrow(InvalidInvoiceCardSettlementError);
    expect(() =>
      InvoiceCardSettlement.restore({ ...recorded(100).toState(), refundedCents: 101 }),
    ).toThrow(InvalidInvoiceCardSettlementError);
  });
});
