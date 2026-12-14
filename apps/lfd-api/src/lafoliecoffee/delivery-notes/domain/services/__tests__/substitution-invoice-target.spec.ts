import { invoicedPretaxCentsOf } from "../substitution-invoice-target.js";
import { CROISSANTS, ORDER, PLANNED_AT } from "./delivered-review.fixture.js";

/**
 * Ce que la facture du mois compte d'un bon, HT : la somme de ses bases
 * imposables, par `simulateInvoiceDossier` lui-même.
 */
describe("invoicedPretaxCentsOf — un bon, tel que la facture le compte", () => {
  const context = { reference: ORDER.orderNumber, createdAt: PLANNED_AT, discounts: [] };

  it("40 croissants à 1,30 € HT : 52,00 € HT", () => {
    expect(invoicedPretaxCentsOf(context, ORDER)).toBe(5_200);
  });

  it("la remise société se déduit de la base, comme sur la facture", () => {
    const note = {
      lines: [CROISSANTS],
      terms: { ...ORDER.terms, discountCents: 200, totalCents: 5_275, vatCents: 275 },
    };

    expect(invoicedPretaxCentsOf(context, note)).toBe(5_000);
  });
});
