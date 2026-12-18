import { invoiceVatBreakdown } from "@lfd/money";

import { InvoiceNumber } from "../../../../numbering/domain/value-objects/invoice-number.js";
import { Invoice } from "../../entities/invoice.js";
import { BANK_CARD } from "../../entities/invoice.types.js";
import { ISSUED_ON, issueInput } from "../../entities/__tests__/invoice-fixtures.js";
import { invoiceCardDueOf, invoiceCardStandingOf, isLinkPayable } from "../invoice-card-due.js";

/**
 * **Le reste dû d'une facture à payer par carte** — lu à l'ouverture de la
 * page : TTC − avoirs émis − règlement par carte. Les dates ne sont
 * comparées qu'entre elles.
 */

const INVOICE = Invoice.issue(issueInput({ paymentMeans: { code: BANK_CARD }, prepayment: null }));
const TTC = INVOICE.totalTtcCents;

type CreditedLine = ReturnType<Invoice["toState"]>["lines"][number];

/** Un avoir de ces lignes, ventilé sur elles seules. */
function creditNote(rank: number, lines: readonly CreditedLine[]): Invoice {
  return Invoice.creditNote({
    id: `cn_${String(rank)}`,
    number: InvoiceNumber.compose("LFD", 2026, 10 + rank),
    issuedOn: ISSUED_ON,
    corrected: INVOICE,
    priorCreditNotes: [],
    orders: [],
    lines,
    vat: invoiceVatBreakdown({
      goods: lines.map((line) => ({ htCents: line.amountCents, vatRate: line.vatRate })),
      allowances: [],
      charges: [],
    }),
  });
}

/** Un avoir de 1,00 € HT sur la première ligne. */
function partialNote(): Invoice {
  const first = INVOICE.toState().lines[0];
  return creditNote(1, first === undefined ? [] : [{ ...first, amountCents: 100 }]);
}

describe("invoiceCardDueOf", () => {
  it("sans avoir ni règlement : tout le TTC, payable", () => {
    const due = invoiceCardDueOf(INVOICE, [], 0);

    expect(due).toEqual({ beforeCardCents: TTC, remainingCents: TTC });
    expect(invoiceCardStandingOf(due)).toEqual({ payable: true, amountCents: TTC });
  });

  it("un avoir partiel baisse le montant de la page", () => {
    const note = partialNote();
    const due = invoiceCardDueOf(INVOICE, [note], 0);

    expect(due.beforeCardCents).toBe(TTC - note.totalTtcCents);
    expect(invoiceCardStandingOf(due)).toEqual({
      payable: true,
      amountCents: TTC - note.totalTtcCents,
    });
  });

  it("réglée par carte : plus rien à payer", () => {
    expect(invoiceCardStandingOf(invoiceCardDueOf(INVOICE, [], TTC))).toEqual({
      payable: false,
      reason: "settled",
    });
  });

  it("un trop-perçu ne rend pas un reste négatif", () => {
    expect(invoiceCardDueOf(INVOICE, [], TTC + 500).remainingCents).toBe(0);
  });

  it("créditée en totalité par ses avoirs : annulée, même si un paiement est rangé", () => {
    const due = invoiceCardDueOf(INVOICE, [creditNote(1, INVOICE.toState().lines)], TTC);

    expect(due.beforeCardCents).toBe(0);
    expect(invoiceCardStandingOf(due)).toEqual({ payable: false, reason: "cancelled" });
  });
});

describe("isLinkPayable", () => {
  it("seule une facture à payer par carte se paie par son lien", () => {
    const debit = Invoice.issue(
      issueInput({ paymentMeans: { code: "59", mandateReference: "RUM-1" } }),
    );
    const acquitted = Invoice.issue(
      issueInput({
        paymentMeans: { code: BANK_CARD },
        prepayment: { amountCents: TTC, paidOn: ISSUED_ON, roundingCents: 0 },
      }),
    );

    expect([INVOICE, debit, acquitted, partialNote()].map(isLinkPayable)).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });
});
