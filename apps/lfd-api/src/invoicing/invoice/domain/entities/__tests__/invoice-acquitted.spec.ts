import { Invoice } from "../invoice.js";
import { BANK_CARD } from "../invoice.types.js";
import { InvoiceNumber } from "../../../../numbering/domain/value-objects/invoice-number.js";
import { ISSUED_ON, LINES, breakdownOf, issueInput } from "./invoice-fixtures.js";

/**
 * **La facture acquittée** : payée par carte à la commande, en entier. C'est
 * la seule règle qui refuse « impayée » ; le récap la lit telle quelle.
 */

const TTC = breakdownOf(LINES).totalCents;

function cardInvoice(prepaidCents: number): Invoice {
  return Invoice.issue(
    issueInput({
      paymentMeans: { code: BANK_CARD },
      prepayment: { amountCents: prepaidCents, paidOn: ISSUED_ON, roundingCents: 0 },
    }),
  );
}

describe("Invoice.isAcquitted", () => {
  it("une facture carte prépayée en entier est acquittée, relue aussi", () => {
    const invoice = cardInvoice(TTC);

    expect(invoice.isAcquitted).toBe(true);
    expect(Invoice.restore(invoice.toState()).isAcquitted).toBe(true);
  });

  it("une facture carte prépayée en partie (encaissée hors ligne pour le reste) ne l'est pas", () => {
    expect(cardInvoice(TTC - 1).isAcquitted).toBe(false);
  });

  it("une facture prélevée ne l'est pas", () => {
    const invoice = Invoice.issue(
      issueInput({ paymentMeans: { code: "59", mandateReference: "RUM-PORT-1" } }),
    );

    expect(invoice.isAcquitted).toBe(false);
  });

  it("un avoir ne l'est pas, même sur une facture acquittée", () => {
    const corrected = cardInvoice(TTC);
    const note = Invoice.creditNote({
      id: "cn_1",
      number: InvoiceNumber.compose("LFD", 2026, 2),
      issuedOn: ISSUED_ON,
      corrected,
      priorCreditNotes: [],
      orders: [],
      lines: LINES,
      vat: breakdownOf(LINES),
    });

    expect(note.isAcquitted).toBe(false);
  });
});
