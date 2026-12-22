import {
  ShelfDeliveryWithoutDepartureError,
  ShelfOrderNotPickupError,
  ShelfOrderNotTodayError,
  ShelfOrderRouteChangeError,
} from "../../errors/shelf-order-errors.js";
import type { OrderSupplyDecision } from "../../value-objects/order-supply.js";
import { Order } from "../order.js";
import type { DraftOrderInput } from "../order.js";
import {
  DAY,
  input,
  LABO,
  placed,
  revised,
} from "../../../revision/domain/entities/__tests__/revisable-order.fixture.js";

/**
 * **La livraison sur stock** (`limites-de-commande/jour-meme-sur-stock.md`,
 * § 4.1) : une `shelf` livrée passe quand la saisie de l'équipe en ouvre la
 * porte et qu'un point fait départ des tournées ; la commande fige ce point
 * comme vitrine source. « Aujourd'hui » est un paramètre de l'agrégat, comparé
 * au seul jour de la fixture (exception étroite du CLAUDE.md § 5).
 */

const DEPOT = "site_depot";

const DELIVERED: DraftOrderInput["fulfillment"] = {
  method: "delivery",
  deliveryZoneId: "zone_1",
  deliveryAddress: LABO,
  deliveryAddressId: null,
  pickupAddress: null,
};

const STAFF_SHELF: OrderSupplyDecision = {
  supply: "shelf",
  today: DAY,
  entryShortcut: null,
  delivery: { departureSiteId: DEPOT },
};

const CLIENT_SHELF: OrderSupplyDecision = { supply: "shelf", today: DAY, entryShortcut: null };

const delivered = () => input({ placedByStaffId: "staff_1", fulfillment: DELIVERED });

function persisted(supply: OrderSupplyDecision, from = delivered()) {
  const order = Order.draft(from, supply, "commercial");
  order.deferPayment();
  return order.toPersistence();
}

describe("Order.draft — une livraison sur stock", () => {
  it("passe par la porte de l'équipe, et fige le point de départ comme vitrine", () => {
    expect(persisted(STAFF_SHELF)).toMatchObject({
      supply: "shelf",
      fulfillmentMethod: "delivery",
      shelfSiteId: DEPOT,
    });
  });

  it("un retrait sur stock garde son point de retrait comme vitrine, même avec la porte ouverte", () => {
    const pickup = input({ placedByStaffId: "staff_1" });

    expect(persisted(STAFF_SHELF, pickup)).toMatchObject({
      fulfillmentMethod: "pickup",
      shelfSiteId: "site_1",
    });
  });

  it("refuse la livraison sans la porte de l'équipe : la commande du client reste hors circuit", () => {
    expect(() => Order.draft(input({ fulfillment: DELIVERED }), CLIENT_SHELF)).toThrow(
      ShelfOrderNotPickupError,
    );
  });

  it("refuse la livraison quand aucun point ne fait départ, en disant où le régler", () => {
    const noDeparture: OrderSupplyDecision = {
      ...STAFF_SHELF,
      delivery: { departureSiteId: null },
    };

    expect(() => Order.draft(delivered(), noDeparture, "commercial")).toThrow(
      ShelfDeliveryWithoutDepartureError,
    );
    expect(() => Order.draft(delivered(), noDeparture, "commercial")).toThrow(
      "Livraison › Point de départ",
    );
  });

  it("refuse une livraison sur stock pour un autre jour qu'aujourd'hui", () => {
    const otherDay: OrderSupplyDecision = { ...STAFF_SHELF, today: "2026-11-09" };

    expect(() => Order.draft(delivered(), otherDay, "commercial")).toThrow(ShelfOrderNotTodayError);
  });
});

describe("Order.recompose — une livraison sur stock garde son acheminement", () => {
  const order = () =>
    placed(
      {
        supply: "shelf",
        shelfSiteId: DEPOT,
        placedByStaffId: "staff_1",
        entryOrigin: "commercial",
        fulfillment: DELIVERED,
      },
      delivered(),
    );

  it("change ses quantités, et garde sa vitrine source", () => {
    const { revision } = Order.recompose(
      order(),
      revised(order(), { placedByStaffId: "staff_1", fulfillment: DELIVERED }),
    );

    expect(revision.state).toMatchObject({ supply: "shelf", shelfSiteId: DEPOT });
  });

  it("refuse de la passer en retrait", () => {
    const pickup = revised(order(), {
      placedByStaffId: "staff_1",
      fulfillment: { ...DELIVERED, method: "pickup", pickupAddress: { ...LABO, siteId: DEPOT } },
    });

    expect(() => Order.recompose(order(), pickup)).toThrow(
      new ShelfOrderRouteChangeError("ord_1", "method"),
    );
  });
});
