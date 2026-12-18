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
 * (`le-bloc-invoicing.md`, § 2.1). Les dates ne sont comparées qu'entre elles.
 */

const TTC = breakdownOf(LINES).totalCents;

function prepaid(): Invoice {
  return Invoice.issue(
    issueInput({
      orders: [{ reference: "ORD-001", receivedOn: "2026-09-29" }],
      dueOn: ISSUED_ON,
      paymentMeans: { code: BANK_CARD },
      prepayment: { amountCents: TTC, paidOn: "2026-09-28", roundingCents: 0 },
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

  describe("sur une part de la facture (une commande d'une facture regroupée)", () => {
    // La part : le pain seul (5,5 %) ; la facture porte aussi le jus (20 %).
    const PART = breakdownOf(LINES.slice(0, 1));

    it("ventile sur la part seule : aucun centime sur un taux qu'elle ne porte pas", () => {
      const note = creditNoteVentilationOf(prepaid(), [], 300, PART);

      expect(note.vat.totalCents).toBe(300);
      expect(note.vat.categories.map((category) => category.rate)).toEqual([5.5]);
    });

    it("solder la part en rend le reste exact, base et TVA", () => {
      const note = creditNoteVentilationOf(prepaid(), [], PART.totalCents, PART);

      expect(note.vat.taxableBaseCents).toBe(PART.taxableBaseCents);
      expect(note.vat.vatCents).toBe(PART.vatCents);
    });

    it("🔴 au-delà de la part : credit_exceeds_remaining, même si la facture porte plus", () => {
      expect(
        refusalOf(() => creditNoteVentilationOf(prepaid(), [], PART.totalCents + 1, PART)),
      ).toBe("credit_exceeds_remaining");
    });

    it("🔴 une part qui dépasserait ce que la facture porte encore : refusée, jamais tronquée", () => {
      const invoice = prepaid();
      const first = creditNoteVentilationOf(invoice, [], PART.totalCents, PART);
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

      expect(refusalOf(() => creditNoteVentilationOf(invoice, [prior], 1, PART))).toBe(
        "credit_exceeds_remaining",
      );
    });
  });
});
