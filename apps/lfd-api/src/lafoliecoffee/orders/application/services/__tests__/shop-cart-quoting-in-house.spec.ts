import { KnownInHousePayers } from "../../../../account/application/commands/__tests__/in-house-doubles.js";
import { FixedOrderPayers, ownPayers } from "../../commands/__tests__/payer-doubles.js";
import { catalogItem, quotingOf } from "./shop-cart-quoting.doubles.js";

/**
 * **Le devis d'un de nos restaurants prédit la commande offerte** — la
 * passation pose l'offre interne (`offerAppliedTo`) ; le devis applique la
 * même, sur la même lecture du payeur.
 */
const CATALOG = [catalogItem("BAN-001", "Banana bread", 1_990_521, 5.5)];
const ONE_BREAD = { lines: [{ sku: "BAN-001", quantity: 2 }], fulfillment: null };

describe("ShopCartQuoting — payeur interne", () => {
  /**
   * Régression : le devis chiffrait au tarif normal, la passation composait
   * une commande offerte, et la boutique refusait en `orders.total_changed`.
   */
  it("le total du devis d'un restaurant maison est nul, comme la commande composée", async () => {
    const { view } = await quotingOf({
      catalog: CATALOG,
      companyStatus: "active",
      payers: ownPayers(new KnownInHousePayers(["resto"])),
    }).quote({ payload: ONE_BREAD, companyId: "resto", buyerUserId: "u" });

    expect(view.totalCents).toBe(0);
    expect(view.vat).toEqual([]);
    expect(view.lines).toHaveLength(1);
    expect(view.subtotalHtCents).toBeGreaterThan(0);
  });

  it("un site dont le principal maison paie est offert aussi", async () => {
    const payers = new FixedOrderPayers(
      new Map([
        [
          "site",
          {
            companyId: "site",
            companyName: "Site",
            groupWithoutDelivery: false,
            billingFollow: {
              payerId: "resto",
              payerName: "Resto",
              payerStatus: "active",
              payerInHouse: true,
            },
            principalId: "resto",
            followsPricing: false,
            inHouse: false,
          },
        ],
      ]),
    );
    const { view } = await quotingOf({ catalog: CATALOG, companyStatus: "active", payers }).quote({
      payload: ONE_BREAD,
      companyId: "site",
      buyerUserId: "u",
    });

    expect(view.totalCents).toBe(0);
  });

  it("une société qui n'est pas maison garde son total", async () => {
    const { view } = await quotingOf({
      catalog: CATALOG,
      companyStatus: "active",
      payers: ownPayers(new KnownInHousePayers(["resto"])),
    }).quote({ payload: ONE_BREAD, companyId: "autre", buyerUserId: "u" });

    expect(view.totalCents).toBeGreaterThan(0);
  });
});
