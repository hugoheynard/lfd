import { invoiceCollectionMeansOf } from "../invoice-collection-means.js";

/**
 * « Pas virement » ne veut plus dire « prélèvement » : la carte (code 48)
 * se lit `card`. Sans code, ou sous une forme illisible, la facture reste
 * « prélèvement », comme le lot l'a toujours jugée.
 */
describe("invoiceCollectionMeansOf — quatre moyens", () => {
  it.each([
    ["le code 48", { code: "48" }, "card"],
    ["le code 58", { code: "58" }, "bank_transfer"],
    ["le code 59", { code: "59", mandateReference: "RUM-1" }, "sepa_debit"],
    ["aucun moyen", null, "sepa_debit"],
    ["un code inconnu", { code: "30" }, "sepa_debit"],
    ["une carte illisible", { code: 48 }, "sepa_debit"],
  ])("%s → %s", (_name, paymentMeans, expected) => {
    expect(invoiceCollectionMeansOf({ nothingDue: false, paymentMeans })).toBe(expected);
  });

  it("rien à payer l'emporte sur la carte", () => {
    expect(invoiceCollectionMeansOf({ nothingDue: true, paymentMeans: { code: "48" } })).toBe(
      "nothing_due",
    );
  });
});
