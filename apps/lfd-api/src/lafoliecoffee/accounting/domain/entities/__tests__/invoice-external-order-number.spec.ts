import { InvalidInvoiceError } from "../../errors/invoice-errors.js";
import { InvoiceNumber } from "../../value-objects/invoice-number.js";
import { Invoice } from "../invoice.js";
import type { InvoiceOrderReference } from "../invoice.types.js";
import { breakdownOf, issueInput, line, LINES } from "./invoice-fixtures.js";

/**
 * **La référence de commande du client sur la pièce** (plan
 * `plan-numero-de-commande-externe.md`, X8 et X17) : la facture la fige avec
 * le HT de chaque bon ; l'avoir recopie les références et jamais le HT.
 * Les dates ne sont comparées qu'entre elles.
 */

const VAT = breakdownOf(LINES);
const REFERENCED: InvoiceOrderReference = {
  orderId: "o_1",
  reference: "ORD-001",
  receivedOn: "2026-09-12",
  externalOrderNumber: "PO-2026-0778",
  pretaxCents: 1_000,
};
const UNREFERENCED: InvoiceOrderReference = {
  orderId: "o_2",
  reference: "ORD-002",
  receivedOn: "2026-09-13",
  pretaxCents: VAT.taxableBaseCents - 1_000,
};
const ORDERS = [REFERENCED, UNREFERENCED];

function referencedInvoice(): Invoice {
  return Invoice.issue(issueInput({ orders: ORDERS }));
}

describe("Invoice.issue — la référence du client et le HT de chaque bon, figés", () => {
  it("garde la référence sur le bon qui la porte, et rien sur l'autre", () => {
    const orders = referencedInvoice().toState().orders;

    expect(orders.map((order) => order.externalOrderNumber)).toEqual(["PO-2026-0778", undefined]);
    expect(orders.map((order) => order.pretaxCents)).toEqual([1_000, VAT.taxableBaseCents - 1_000]);
  });

  it("refuse une référence vide", () => {
    const blank = [{ ...REFERENCED, externalOrderNumber: "  " }, UNREFERENCED];

    expect(() => Invoice.issue(issueInput({ orders: blank }))).toThrow(InvalidInvoiceError);
  });

  it("refuse un HT de bon qui n'est pas un nombre entier de centimes", () => {
    const fractional = [
      { ...REFERENCED, pretaxCents: 999.5 },
      { ...UNREFERENCED, pretaxCents: VAT.taxableBaseCents - 999.5 },
    ];

    expect(() => Invoice.issue(issueInput({ orders: fractional }))).toThrow(InvalidInvoiceError);
  });
});

describe("Invoice.creditNote — les références recopiées, sans le HT (X17)", () => {
  const corrected = referencedInvoice();
  const lines = [line("PAIN", 5.5, 400)];
  const note = Invoice.creditNote({
    id: "cn_1",
    number: InvoiceNumber.compose("LFD", 2026, 2),
    issuedOn: "2026-10-03",
    corrected,
    priorCreditNotes: [],
    orders: corrected.toState().orders,
    lines,
    vat: breakdownOf(lines),
  });

  it("recopie la référence de chaque bon cité", () => {
    expect(note.toState().orders.map((order) => order.externalOrderNumber)).toEqual([
      "PO-2026-0778",
      undefined,
    ]);
  });

  it("ne porte aucun HT de bon : celui de la facture serait faux sur un avoir partiel", () => {
    expect(note.toState().orders.some((order) => "pretaxCents" in order)).toBe(false);
  });
});
