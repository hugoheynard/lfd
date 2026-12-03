import { Invoice } from "../../entities/invoice.js";
import { BANK_CARD } from "../../entities/invoice.types.js";
import {
  breakdownOf,
  ISSUED_ON,
  issuedInvoice,
  issueInput,
  LINES,
} from "../../entities/__tests__/invoice-fixtures.js";
import { CreditNoteRequestRefusedError } from "../../errors/credit-note-request-errors.js";
import { InvoiceNumber } from "../../../../numbering/domain/value-objects/invoice-number.js";
import { creditNoteVentilationOf } from "../credit-note-request.js";

/**
 * **L'avoir d'un remboursement refusé par code, avant tout numéro**
 * (`plan-bloc-invoicing.md`, § 3.2). Les dates ne sont comparées qu'entre elles.
 */

const TTC = breakdownOf(LINES).totalCents;

function prepaid(): Invoice {
  return Invoice.issue(
    issueInput({
      orders: [{ reference: "ORD-001", receivedOn: "2026-09-29" }],
      dueOn: ISSUED_ON,
      paymentMeans: { code: BANK_CARD },
      prepayment: { amountCents: TTC, paidOn: "2026-09-28" },
    }),
  );
}

function refusalOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error: unknown) {
    return error instanceof CreditNoteRequestRefusedError ? error.refusal : "autre";
  }
}

describe("creditNoteVentilationOf", () => {
  it("ventile le montant sur une facture acquittée", () => {
    const note = creditNoteVentilationOf(prepaid(), [], 300);

    expect(note.vat.totalCents).toBe(300);
    expect(note.lines.every((line) => line.itemReference === "REMBOURSEMENT")).toBe(true);
  });

  it("🔴 une facture non acquittée : credit_not_prepaid, même pour un montant trop grand", () => {
    expect(refusalOf(() => creditNoteVentilationOf(issuedInvoice(), [], 300))).toBe(
      "credit_not_prepaid",
    );
    expect(refusalOf(() => creditNoteVentilationOf(issuedInvoice(), [], TTC + 1))).toBe(
      "credit_not_prepaid",
    );
  });

  it("🔴 au-delà de ce qui reste : credit_exceeds_remaining, avoirs antérieurs comptés", () => {
    const invoice = prepaid();
    const first = creditNoteVentilationOf(invoice, [], TTC - 100);
    const prior = Invoice.creditNote({
      id: "cn_1",
      number: InvoiceNumber.compose("LFD", 2026, 2),
      issuedOn: ISSUED_ON,
      corrected: invoice,
      priorCreditNotes: [],
      orders: [],
      lines: first.lines,
      vat: first.vat,
    });

    expect(refusalOf(() => creditNoteVentilationOf(invoice, [prior], 101))).toBe(
      "credit_exceeds_remaining",
    );
    expect(creditNoteVentilationOf(invoice, [prior], 100).vat.totalCents).toBe(100);
  });
});
