import { QuantityOffMultipleError } from "../../../domain/errors/sale-quantity-errors.js";
import { catalogItem, quotingOf, type QuotingSetup } from "./shop-cart-quoting.doubles.js";

/**
 * **Le devis contre le multiple de commande** —
 * `documentation/catalogue/plan-multiple-de-commande.md`, Q4, Q5 : chaque
 * clientèle son multiple, lu sur le TOTAL d'un SKU, par la règle que la
 * passation emprunte aussi (`OrderLinePricing`).
 */

/** Le pain lobster : par 12 pour un pro, par 6 pour un particulier. */
const LOBSTER = {
  ...catalogItem("BRD-LOB-1", "Pain lobster", 90_000, 5.5),
  orderMultiples: { pro: 12, public: 6 },
};

const PRO = { companyId: "co_pro", buyerUserId: "user_pro" } as const;
const NO_COMPANY = { companyId: null, buyerUserId: null } as const;

function quoting(over: Partial<QuotingSetup> = {}) {
  return quotingOf({ catalog: [LOBSTER], companyStatus: "active", ...over });
}

function lobsters(quantity: number) {
  return { sku: "BRD-LOB-1", quantity };
}

describe("ShopCartQuoting — le multiple de commande", () => {
  it("refuse 15 à un pro tenu par 12", async () => {
    const refusal = quoting().quote({
      ...PRO,
      payload: { lines: [lobsters(15)], fulfillment: null },
    });

    await expect(refusal).rejects.toThrow(QuantityOffMultipleError);
    await expect(refusal).rejects.toMatchObject({ multiple: 12, quantity: 15 });
  });

  it("chiffre 24 pour un pro", async () => {
    const { view } = await quoting().quote({
      ...PRO,
      payload: { lines: [lobsters(24)], fulfillment: null },
    });

    expect(view.lines).toEqual([expect.objectContaining({ sku: "BRD-LOB-1", quantity: 24 })]);
  });

  it("tient un particulier à SON multiple", async () => {
    const pricing = quoting({ companyStatus: null });

    await expect(
      pricing.quote({ ...NO_COMPANY, payload: { lines: [lobsters(15)], fulfillment: null } }),
    ).rejects.toThrow(QuantityOffMultipleError);
    const { view } = await pricing.quote({
      ...NO_COMPANY,
      payload: { lines: [lobsters(18)], fulfillment: null },
    });
    expect(view.lines[0]).toMatchObject({ quantity: 18 });
  });

  it("lit le total du SKU : deux lignes de 6 font les 12 du multiple", async () => {
    const { view } = await quoting().quote({
      ...PRO,
      payload: { lines: [lobsters(6), lobsters(6)], fulfillment: null },
    });

    expect(view.lines[0]).toMatchObject({ sku: "BRD-LOB-1", quantity: 12 });
  });
});
