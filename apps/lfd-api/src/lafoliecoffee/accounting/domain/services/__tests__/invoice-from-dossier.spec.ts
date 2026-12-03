import { InvoiceIssuanceBlockedError } from "../../errors/invoice-issuance-blocked.error.js";
import { guarded } from "./guarded-fixtures.js";
import { issueInput } from "../../../../../invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import { invoiceFromDossier, type InvoiceFromDossierInput } from "../invoice-from-dossier.js";
import { frozenOrder } from "./collection-fixtures.js";

/**
 * La facture émise depuis le dossier calculé (lot E1, ce qu'E4 appellera).
 * Les dates ne sont comparées qu'entre elles — jamais à l'horloge.
 */

const PLACED = new Date("2026-09-15T08:00:00.000Z");

function input(overrides: Partial<InvoiceFromDossierInput> = {}): InvoiceFromDossierInput {
  const bons = [
    { ...frozenOrder("ORD-001", PLACED), requestedDeliveryDate: "2026-09-16" },
    { ...frozenOrder("ORD-002", PLACED), discountCents: 100, deliveryFeeCents: 300 },
  ];
  const computed = simulateInvoiceDossier(bons).invoice;
  // Les HT des bons tombent sur la base du dossier (§ 5).
  const { lines: _lines, vat: _vat, ...issue } = issueInput({ vat: computed.vat });
  return { ...issue, orders: guarded(issue.orders), computed, ...overrides };
}

describe("invoiceFromDossier", () => {
  it("reprend lignes et ventilation du dossier, sans recalcul", () => {
    const given = input();
    const state = invoiceFromDossier(given).toState();
    expect(state.vat).toBe(given.computed.vat);
    expect(state.lines).toEqual([
      {
        itemReference: "PAIN-1",
        label: "Pain",
        unitCode: "H87",
        quantityThousandths: 2_000,
        unitPriceMillicents: 948_000,
        vatRate: 5.5,
        amountCents: 1_896,
      },
    ]);
  });

  it("porte la remise et le port dans la ventilation, et le total du dossier", () => {
    const given = input();
    const { computed } = given;
    const invoice = invoiceFromDossier(given);
    expect(invoice.totalTtcCents).toBe(computed.totalCents);
    expect(computed.vat.allowancesCents).toBe(100);
    expect(computed.vat.chargesCents).toBe(300);
  });

  it("ne reprend pas la date DEMANDÉE comme date de livraison", () => {
    const state = invoiceFromDossier(input()).toState();
    expect(state.orders.map((o) => o.receivedOn)).toEqual(["2026-09-12", "2026-09-13"]);
    expect(JSON.stringify(state)).not.toContain("2026-09-16");
  });

  it("refuse d'émettre pour un acheteur sans SIREN", () => {
    const { buyer } = issueInput();
    expect(() =>
      invoiceFromDossier(input({ buyer: buyer === null ? null : { ...buyer, siren: "" } })),
    ).toThrow(InvoiceIssuanceBlockedError);
  });

  /** M5 (plan `plan-zero-faille.md`, lot ZA) : la date de livraison ne s'invente pas. */
  it("refuse un bon sans date de livraison, en le nommant avec le geste de sortie", () => {
    const issue = () =>
      invoiceFromDossier(
        input({
          orders: guarded([
            { orderId: "o_1", reference: "ORD-001", receivedOn: "2026-09-12" },
            { orderId: "o_2", reference: "ORD-002", receivedOn: null },
          ]),
        }),
      );
    expect(issue).toThrow(InvoiceIssuanceBlockedError);
    expect(issue).toThrow(/Le bon ORD-002 n'a pas de date de livraison/u);
    expect(issue).toThrow(/Enregistrer son retrait ou sa livraison/u);
    expect(issue).not.toThrow(/ORD-001/u);
  });

  it("dit les manques des parties avant ceux des bons, dans la même erreur", () => {
    const given = input({
      sellerFacts: null,
      orders: guarded([{ orderId: "o_2", reference: "ORD-002", receivedOn: null }]),
    });
    let codes: readonly string[] = [];
    try {
      invoiceFromDossier(given);
    } catch (error: unknown) {
      if (error instanceof InvoiceIssuanceBlockedError) {
        codes = error.blockers.map((blocker) => blocker.code);
      }
    }
    expect(codes).toEqual(["no_issuer", "order_delivery_unknown"]);
  });
});
