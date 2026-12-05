import { CreditNoteExceedsInvoiceError, InvalidInvoiceError } from "../../errors/invoice-errors.js";
import { InvoiceNumber } from "../../../../numbering/domain/value-objects/invoice-number.js";
import { Invoice } from "../invoice.js";
import { SEPA_CREDIT_TRANSFER, SEPA_DIRECT_DEBIT } from "../invoice.types.js";
import {
  BUYER,
  breakdownOf,
  DUE_ON,
  issueInput,
  issuedInvoice,
  line,
  NOTHING_DUE_LINES,
  nothingDueBreakdown,
  nothingDueOverrides,
} from "./invoice-fixtures.js";

/**
 * **La facture rien à payer** (plan des commandes à zéro, § 2.4) : permise à
 * total nul seulement, sans échéance ni moyen ; une facture à payer garde son
 * échéance ; l'avoir à zéro n'est permis que contre elle.
 */

const PUBLIC_BUYER = { ...BUYER, name: "École du Mont-Blanc", legalForm: "public_establishment" };

function nothingDue(): Invoice {
  return Invoice.issue(issueInput(nothingDueOverrides()));
}

function zeroCreditNote(corrected: Invoice): Invoice {
  return Invoice.creditNote({
    id: "cn_zero",
    number: InvoiceNumber.compose("LFD", 2026, 2),
    issuedOn: "2026-10-03",
    corrected,
    priorCreditNotes: [],
    orders: [],
    lines: issueInput({ lines: NOTHING_DUE_LINES }).lines,
    vat: nothingDueBreakdown(),
  });
}

describe("Invoice.issue — rien à payer", () => {
  it("émet une facture 380 à total nul, sans échéance ni moyen", () => {
    const invoice = nothingDue();
    expect(invoice.isNothingDue).toBe(true);
    expect(invoice.isCreditNote).toBe(false);
    expect(invoice.totalTtcCents).toBe(0);
    expect(invoice.toState()).toMatchObject({
      type: "380",
      dueOn: null,
      paymentMeans: null,
      prepayment: null,
      nothingDue: true,
    });
  });

  it("🔴 une facture 380 à total nul sans « rien à payer » est refusée : elle appellerait un paiement de 0 €", () => {
    expect(() =>
      Invoice.issue(
        issueInput({
          ...nothingDueOverrides(),
          nothingDue: false,
          dueOn: DUE_ON,
          paymentMeans: null,
        }),
      ),
    ).toThrow(/total nul : elle s'émet « rien à payer »/);
  });

  it("une facture ordinaire ne l'est pas", () => {
    expect(issuedInvoice().isNothingDue).toBe(false);
    expect(issuedInvoice().toState().nothingDue).toBe(false);
  });

  it("refuse « rien à payer » sur une facture qui porte un montant", () => {
    const issue = (): Invoice => Invoice.issue(issueInput({ dueOn: null, nothingDue: true }));
    expect(issue).toThrow(InvalidInvoiceError);
    expect(issue).toThrow(/n'est permis qu'à total nul/u);
  });

  it("refuse une échéance sur une facture rien à payer", () => {
    expect(() => Invoice.issue(issueInput({ ...nothingDueOverrides(), dueOn: DUE_ON }))).toThrow(
      /ni échéance, ni moyen de paiement/u,
    );
  });

  it.each([
    ["le prélèvement", { code: SEPA_DIRECT_DEBIT, mandateReference: "RUM-1" }],
    ["le virement", { code: SEPA_CREDIT_TRANSFER }],
  ] as const)("refuse %s sur une facture rien à payer", (_name, paymentMeans) => {
    expect(() => Invoice.issue(issueInput({ ...nothingDueOverrides(), paymentMeans }))).toThrow(
      InvalidInvoiceError,
    );
  });

  it("refuse une facture à payer sans échéance : elle se lirait comme un avoir", () => {
    expect(() => Invoice.issue(issueInput({ dueOn: null }))).toThrow(/n'a pas d'échéance/u);
  });

  it("une facture d'organisme public rien à payer n'est pas « au prélèvement »", () => {
    const invoice = Invoice.issue(issueInput({ ...nothingDueOverrides(), buyer: PUBLIC_BUYER }));
    expect(invoice.isNothingDue).toBe(true);
  });

  it("se relit telle quelle, et une relecture incohérente est refusée", () => {
    const state = nothingDue().toState();
    expect(Invoice.restore(state).isNothingDue).toBe(true);
    expect(() => Invoice.restore({ ...state, dueOn: DUE_ON })).toThrow(InvalidInvoiceError);
  });
});

describe("Invoice.creditNote — l'avoir à zéro", () => {
  it("annule une facture rien à payer par un avoir à zéro, qui ne doit rien lui-même", () => {
    const corrected = nothingDue();
    const note = zeroCreditNote(corrected);
    expect(note.isCreditNote).toBe(true);
    expect(note.totalTtcCents).toBe(0);
    expect(note.toState()).toMatchObject({
      type: "381",
      correctedInvoiceId: corrected.id,
      dueOn: null,
      paymentMeans: null,
      nothingDue: false,
    });
  });

  it("refuse toujours l'avoir à zéro contre une facture à payer", () => {
    const lines = [line("PAIN", 5.5, 0)];
    expect(() =>
      Invoice.creditNote({
        id: "cn_zero",
        number: InvoiceNumber.compose("LFD", 2026, 2),
        issuedOn: "2026-10-03",
        corrected: issuedInvoice(),
        priorCreditNotes: [],
        orders: [],
        lines: issueInput({ lines }).lines,
        vat: breakdownOf(lines),
      }),
    ).toThrow(CreditNoteExceedsInvoiceError);
  });
});
