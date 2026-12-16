import type { ShippableItem } from "../../ports/shippable-items.js";
import { Shipment, type ShipmentPlan } from "../shipment.js";

/** Des jours comparés entre eux seulement, jamais à l'horloge. */
export const DAYS = {
  departure: "2000-01-10",
  expected: "2000-02-10",
  arrival: "2000-02-12",
  today: "2000-03-01",
} as const;

export const WAREHOUSE = { id: "wh-1", name: "Entrepôt de Lyon" };

export function plannedShipment(overrides: Partial<ShipmentPlan> = {}): Shipment {
  return Shipment.plan({
    id: "sh-1",
    reference: "MSKU-1234565",
    carrier: null,
    destination: WAREHOUSE,
    expectedArrivalOn: null,
    plannedAt: new Date(0),
    ...overrides,
  });
}

export function shippable(overrides: Partial<ShippableItem> = {}): ShippableItem {
  return {
    orderItemId: "it-1",
    orderId: "po-1",
    orderReference: "PO-2000-0001",
    orderStatus: "placed",
    supplierId: "sup-1",
    sku: "MUG",
    ordered: 100,
    shippedElsewhere: 0,
    carriedHere: 0,
    ...overrides,
  };
}

export function departedShipment(): Shipment {
  const shipment = plannedShipment();
  shipment.setLine(shippable(), 40);
  shipment.depart(DAYS.departure, DAYS.today);
  return shipment;
}
