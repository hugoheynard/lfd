import { InvalidInvoiceError } from "../../errors/invoice-errors.js";
import { Invoice } from "../invoice.js";
import { amountDueCents, MAX_INVOICE_ROUNDING_CENTS } from "../invoice-prepayment.js";
import { BANK_CARD, type InvoicePrepayment } from "../invoice.types.js";
import { ISSUED_ON, LINES, breakdownOf, issueInput } from "./invoice-fixtures.js";

/**
 * **L'arrondi (BT-114)** (`plan-facture-carte-regroupee.md`, § 8.12) : il ne
 * vit que sur une facture acquittée, il est borné, et le déjà payé se borne
 * par le TTC arrondi. Reste à payer = TTC + arrondi − déjà payé.
 */

const TTC = breakdownOf(LINES).totalCents;

function cardInvoice(prepayment: Omit<InvoicePrepayment, "paidOn">): Invoice {
  return Invoice.issue(
    issueInput({
      paymentMeans: { code: BANK_CARD },
      prepayment: { ...prepayment, paidOn: ISSUED_ON },
    }),
  );
}

describe("Invoice — l'arrondi d'une facture acquittée", () => {
  it("un arrondi négatif : l'encaissé est sous le TTC, rien n'est dû, la pièce est acquittée", () => {
    const invoice = cardInvoice({ amountCents: TTC - 1, roundingCents: -1 });

    expect(amountDueCents(invoice.toState())).toBe(0);
    expect(invoice.isAcquitted).toBe(true);
    expect(Invoice.restore(invoice.toState()).toState().prepayment).toEqual({
      amountCents: TTC - 1,
      paidOn: ISSUED_ON,
      roundingCents: -1,
    });
  });

  it("un arrondi positif admet un déjà payé au-dessus du TTC, jamais au-dessus du TTC arrondi", () => {
    expect(cardInvoice({ amountCents: TTC + 2, roundingCents: 2 }).isAcquitted).toBe(true);
    expect(() => cardInvoice({ amountCents: TTC + 3, roundingCents: 2 })).toThrow(
      InvalidInvoiceError,
    );
    expect(() => cardInvoice({ amountCents: TTC, roundingCents: -1 })).toThrow(InvalidInvoiceError);
  });

  it("refuse un arrondi au-delà de la borne, ou qui n'est pas un entier", () => {
    const beyond = MAX_INVOICE_ROUNDING_CENTS + 1;

    expect(() => cardInvoice({ amountCents: TTC - beyond, roundingCents: -beyond })).toThrow(
      InvalidInvoiceError,
    );
    expect(() => cardInvoice({ amountCents: TTC, roundingCents: 0.5 })).toThrow(
      InvalidInvoiceError,
    );
  });

  it("une pièce sans déjà payé n'a pas d'arrondi : son reste dû est son TTC", () => {
    const invoice = Invoice.issue(issueInput());

    expect(invoice.toState().prepayment).toBeNull();
    expect(amountDueCents(invoice.toState())).toBe(TTC);
  });
});
