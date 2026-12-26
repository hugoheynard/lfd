import { Order } from "../../entities/order.js";
import type { OrderSupplyDecision } from "../../value-objects/order-supply.js";
import {
  DAY,
  LABO,
  input,
  placed,
} from "../../../revision/domain/entities/__tests__/revisable-order.fixture.js";
import { revisedShelfClaimOf, shelfClaimOf, type ShelfClaimSource } from "../shelf-circuit.js";

/**
 * **Le point d'une prise sur stock** (limites-de-commande/jour-meme-sur-stock.md,
 * § 4.2, lot D1) : la vitrine source quand la commande la porte, sinon son
 * point de retrait — le repli des commandes d'avant la colonne.
 *
 * « Aujourd'hui » est un paramètre de l'agrégat, jamais lu à l'horloge : le
 * jour ci-dessous n'est comparé qu'à lui-même (exception étroite du
 * CLAUDE.md § 5).
 */

const SHELF: OrderSupplyDecision = { supply: "shelf", today: DAY, entryShortcut: null };

const source = (over: Partial<ShelfClaimSource> = {}): ShelfClaimSource => ({
  companyId: null,
  supply: "shelf",
  shelfSiteId: null,
  requestedDeliveryDate: new Date(`${DAY}T00:00:00.000Z`),
  pickupAddress: { ...LABO, siteId: "site_pickup" },
  lines: [{ sku: "VIE-001", productName: "Croissant", saleUnit: "piece", quantity: 3 }],
  ...over,
});

describe("shelfClaimOf — le point de la prise", () => {
  it("prend la vitrine source quand la commande la porte", () => {
    expect(shelfClaimOf(source({ shelfSiteId: "site_shelf" }), false)?.siteId).toBe("site_shelf");
  });

  it("retombe sur le point de retrait d'une commande d'avant la colonne", () => {
    expect(shelfClaimOf(source(), false)?.siteId).toBe("site_pickup");
  });

  it("garde la vitrine source même sans adresse de retrait", () => {
    const claim = shelfClaimOf(source({ shelfSiteId: "site_shelf", pickupAddress: null }), false);
    expect(claim?.siteId).toBe("site_shelf");
  });

  it("ne rend aucun point sans vitrine source ni retrait", () => {
    expect(shelfClaimOf(source({ pickupAddress: null }), false)?.siteId).toBeNull();
  });

  it("ne prend rien pour une ligne offerte", () => {
    const [croissant] = source().lines;
    const lines = [
      { sku: "VIE-001", productName: "Croissant", saleUnit: "piece" as const, quantity: 3 },
      {
        sku: "CID-1",
        productName: "Cidre",
        saleUnit: "piece" as const,
        quantity: 3,
        giftOfferId: "offer_1",
      },
    ];

    expect(shelfClaimOf(source({ lines }), false)?.lines).toEqual([croissant]);
  });

  it("ne rend aucune prise pour une commande fabriquée", () => {
    expect(shelfClaimOf(source({ supply: "planned", shelfSiteId: null }), false)).toBeNull();
  });
});

describe("revisedShelfClaimOf — le point que la révision rejuge", () => {
  it("prend la vitrine source quand la commande la porte", () => {
    const order = placed({ supply: "shelf", shelfSiteId: "site_shelf" });
    expect(revisedShelfClaimOf(order)?.siteId).toBe("site_shelf");
  });

  it("retombe sur le point de retrait d'une commande d'avant la colonne", () => {
    const order = placed({ supply: "shelf", shelfSiteId: null });
    expect(revisedShelfClaimOf(order)?.siteId).toBe("site_1");
  });
});

describe("Order.draft — la vitrine source d'un retrait sur stock", () => {
  it("fige le point de retrait comme vitrine source", () => {
    const state = draftedState(SHELF);
    expect(state.shelfSiteId).toBe("site_1");
  });

  it("ne pose aucune vitrine sur une commande fabriquée", () => {
    expect(draftedState({ supply: "planned" }).shelfSiteId).toBeNull();
  });
});

function draftedState(decision: OrderSupplyDecision): ReturnType<Order["toPersistence"]> {
  const order = Order.draft(input(), decision);
  order.deferPayment();
  return order.toPersistence();
}
