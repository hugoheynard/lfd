import { invoiceCollectionMeansOf } from "../invoice-collection-means.js";

/**
 * Le moyen d'encaissement d'une facture émise, relu sur sa tête : « rien à
 * payer » d'abord (plan des commandes à zéro, § 2.4) — une facture à total
 * nul n'a pas de moyen, et un moyen absent se lirait sinon « prélèvement ».
 */
describe("invoiceCollectionMeansOf", () => {
  it("rien à payer : jamais le prélèvement, quel que soit le moyen relu", () => {
    expect(invoiceCollectionMeansOf({ nothingDue: true, paymentMeans: null })).toBe("nothing_due");
  });

  it("le virement pour le code 58", () => {
    expect(invoiceCollectionMeansOf({ nothingDue: false, paymentMeans: { code: "58" } })).toBe(
      "bank_transfer",
    );
  });

  it.each([
    ["le code 59", { code: "59", mandateReference: "RUM-1" }],
    ["aucun moyen", null],
    ["une forme illisible", { code: 58 }],
  ])("%s : le prélèvement, comme avant", (_name, paymentMeans) => {
    expect(invoiceCollectionMeansOf({ nothingDue: false, paymentMeans })).toBe("sepa_debit");
  });
});
