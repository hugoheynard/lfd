import { invoiceDocumentOf } from "../../../../documents/domain/services/invoice-document-of.js";
import { billingPeriod } from "../../../../documents/domain/services/facturx-settlement.js";
import { renderFacturXml } from "../../../../documents/domain/services/facturx-xml.js";
import { billingPeriodLines } from "../../../../documents/domain/services/invoice-pdf-header.js";
import { InvoiceNumber } from "../../../../numbering/domain/value-objects/invoice-number.js";
import { toInvoice, toInvoiceCreate } from "../../../infrastructure/invoice.mapper.js";
import { rowOf } from "../../../infrastructure/__tests__/invoice-rows.js";
import { InvalidInvoiceError } from "../../errors/invoice-errors.js";
import { Invoice } from "../invoice.js";
import { issueInput, issuedInvoice } from "./invoice-fixtures.js";

/** La période d'une facture périodique. Les dates ne sont comparées qu'entre elles. */
const WEEK = { start: "2026-09-21", end: "2026-09-27" };
const CAUGHT_UP = [
  { reference: "ORD-001", receivedOn: "2026-09-12" },
  { reference: "ORD-002", receivedOn: "2026-09-24" },
];
const periodic = (over: Parameters<typeof issueInput>[0] = {}): Invoice =>
  Invoice.issue(issueInput({ billingPeriod: WEEK, orders: CAUGHT_UP, ...over }));
const days = (xml: string): readonly string[] =>
  [...xml.matchAll(/format="102">(\d{8})</gu)].map((match) => match[1] ?? "");

describe("la période figée sur la facture", () => {
  it("se garde à l'écriture et à la relecture, jour pour jour", () => {
    const invoice = periodic();
    expect(toInvoiceCreate(invoice)).toMatchObject({
      billingPeriodStart: new Date("2026-09-21T00:00:00.000Z"),
      billingPeriodEnd: new Date("2026-09-27T00:00:00.000Z"),
    });
    expect(toInvoice(rowOf(invoice)).toState()).toEqual(invoice.toState());
  });

  it("absente, la pièce se relit à l'identique, sans le champ", () => {
    const plain = issuedInvoice();
    expect(toInvoiceCreate(plain)).toMatchObject({
      billingPeriodStart: null,
      billingPeriodEnd: null,
    });
    expect(toInvoice(rowOf(plain)).toState()).toEqual(plain.toState());
    expect(plain.toState()).not.toHaveProperty("billingPeriod");
  });

  it("refuse une fin avant le début, et un jour qui n'existe pas", () => {
    for (const wrong of [
      { start: "2026-09-27", end: "2026-09-21" },
      { start: "2026-09-31", end: "2026-10-01" },
    ]) {
      expect(() => periodic({ billingPeriod: wrong })).toThrow(InvalidInvoiceError);
    }
  });

  it("ne passe pas à l'avoir", () => {
    const corrected = periodic();
    const { orders, lines, vat } = corrected.toState();
    const note = Invoice.creditNote({
      id: "cn_1",
      number: InvoiceNumber.compose("LFD", 2026, 2),
      issuedOn: "2026-10-03",
      corrected,
      priorCreditNotes: [],
      orders,
      lines,
      vat,
    });
    expect(note.toState()).not.toHaveProperty("billingPeriod");
  });
});

describe("ce que la pièce en dit", () => {
  it("BG-14 est la période, même quand un bon rattrapé a été livré avant elle", () => {
    expect(days(billingPeriod(invoiceDocumentOf(periodic().toState())))).toEqual([
      "20260921",
      "20260927",
    ]);
  });

  it("un seul bon : la période, et toujours sa date de livraison (BT-72)", () => {
    const xml = renderFacturXml(
      periodic({ orders: [{ reference: "ORD-002", receivedOn: "2026-09-24" }] }),
    );
    expect(xml).toContain("BillingSpecifiedPeriod");
    expect(xml).toContain("ActualDeliverySupplyChainEvent");
    expect(days(xml)).toContain("20260924");
  });

  it("imprimée du premier au dernier jour ; un seul jour se dit « le »", () => {
    expect(billingPeriodLines({ billingPeriod: WEEK })).toEqual([
      "Période : du 21/09/2026 au 27/09/2026",
    ]);
    expect(
      billingPeriodLines({ billingPeriod: { start: "2026-10-01", end: "2026-10-01" } }),
    ).toEqual(["Période : le 01/10/2026"]);
    expect(billingPeriodLines({})).toEqual([]);
  });
});
