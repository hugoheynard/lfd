import { QuantityOffMultipleError } from "../../errors/sale-quantity-errors.js";
import { ensureOrderMultiple, type ArticleOrderMultipleTerms } from "../sale-quantity-rules.js";

/** Le pain lobster se vend à la plaque de douze (`plan-multiple-de-commande.md`, Q4, Q8). */
const LOBSTER: ArticleOrderMultipleTerms = {
  sku: "BRD-LOB-1",
  name: "Pain lobster",
  saleUnit: "piece",
  orderMultiple: 12,
};

describe("ensureOrderMultiple — le multiple de commande en pièces", () => {
  it("accepte 12 et 24", () => {
    expect(() => ensureOrderMultiple(LOBSTER, 12)).not.toThrow();
    expect(() => ensureOrderMultiple(LOBSTER, 24)).not.toThrow();
  });

  it("refuse 15, en nommant l'article, le multiple et les deux voisins", () => {
    const refusal = () => ensureOrderMultiple(LOBSTER, 15);

    expect(refusal).toThrow(QuantityOffMultipleError);
    expect(refusal).toThrow(
      "Pain lobster (BRD-LOB-1) se commande par 12 : 15 n'en est pas un multiple. " +
        "Choisissez 12 ou 24, ou retirez la ligne.",
    );
  });

  it("refuse 6, sous le multiple : un seul voisin à proposer", () => {
    const refusal = () => ensureOrderMultiple(LOBSTER, 6);

    expect(refusal).toThrow(QuantityOffMultipleError);
    expect(refusal).toThrow("Choisissez 12, ou retirez la ligne.");
  });

  it("ne juge pas un article au poids : son pas est en grammes", () => {
    expect(() => ensureOrderMultiple({ ...LOBSTER, saleUnit: "weight" }, 250)).not.toThrow();
  });

  it("ne juge rien sans multiple", () => {
    expect(() => ensureOrderMultiple({ ...LOBSTER, orderMultiple: null }, 15)).not.toThrow();
  });

  it("le refus est un 409 qui porte son code", () => {
    expect(new QuantityOffMultipleError("BRD-LOB-1", "Pain lobster", 15, 12)).toMatchObject({
      code: "orders.line.quantity_off_multiple",
      category: "business",
    });
  });
});
