import { InvalidInvoiceError } from "../../errors/invoice-errors.js";
import { Invoice } from "../invoice.js";
import { isCardToPay } from "../invoice-prepayment.js";
import { BANK_CARD } from "../invoice.types.js";
import { standaloneInput } from "./invoice-standalone-fixtures.js";
import { DUE_ON, ISSUED_ON, issueInput } from "./invoice-fixtures.js";

/**
 * **La facture à payer par carte** (plan `plan-facture-payee-par-lien.md`,
 * § 9.1 B2) : le moyen 48 sans « déjà payé » est une facture à payer, qui
 * porte son échéance. Le déjà payé, lui, ne vient qu'avec la carte. Les dates
 * ne sont comparées qu'entre elles.
 */

function toPay(overrides: Parameters<typeof issueInput>[0] = {}): Invoice {
  return Invoice.issue(
    issueInput({ paymentMeans: { code: BANK_CARD }, prepayment: null, ...overrides }),
  );
}

describe("Invoice — la facture à payer par carte", () => {
  it("s'émet au moyen 48 sans déjà payé, avec son échéance, et se relit à l'identique", () => {
    const invoice = toPay();

    expect(invoice.toState()).toMatchObject({
      paymentMeans: { code: BANK_CARD },
      prepayment: null,
      dueOn: DUE_ON,
    });
    expect(isCardToPay(invoice.toState())).toBe(true);
    expect(invoice.isAcquitted).toBe(false);
    expect(invoice.isPrepaid).toBe(false);
    expect(Invoice.restore(invoice.toState()).toState()).toEqual(invoice.toState());
  });

  it("refuse l'émission sans échéance", () => {
    expect(() => toPay({ dueOn: null })).toThrow(InvalidInvoiceError);
  });

  it("refuse de relire une facture carte sans déjà payé ni échéance", () => {
    const state = { ...toPay().toState(), dueOn: null };

    expect(() => Invoice.restore(state)).toThrow(/à payer par carte et n'a pas d'échéance/u);
  });

  it("refuse un déjà payé sans la carte", () => {
    const prepayment = { amountCents: 100, paidOn: ISSUED_ON, roundingCents: 0 };

    expect(() => Invoice.issue(issueInput({ paymentMeans: null, prepayment }))).toThrow(
      /ne vient qu'avec le moyen carte/u,
    );
  });

  it("une carte avec déjà payé n'est pas à payer", () => {
    const head = {
      paymentMeans: { code: BANK_CARD },
      prepayment: { amountCents: 100, paidOn: ISSUED_ON, roundingCents: 0 },
    } as const;

    expect(isCardToPay(head)).toBe(false);
    expect(isCardToPay({ paymentMeans: null, prepayment: null })).toBe(false);
  });

  it("une facture sans bon s'émet aussi à payer par carte", () => {
    const invoice = Invoice.issueStandalone(
      standaloneInput({ paymentMeans: { code: BANK_CARD }, prepayment: null }),
    );

    expect(isCardToPay(invoice.toState())).toBe(true);
    expect(() =>
      Invoice.issueStandalone(
        standaloneInput({ paymentMeans: { code: BANK_CARD }, prepayment: null, dueOn: null }),
      ),
    ).toThrow(InvalidInvoiceError);
  });
});
