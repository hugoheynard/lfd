import { InvalidEventOrderError } from "../errors/event-order-errors.js";
import { EventDeliveryAddress, type EventDeliveryAddressFields } from "./event-delivery-address.js";

/** Le retrait à un point, ou la livraison à une adresse : jamais les deux. */
export type EventFulfillment =
  | { readonly method: "pickup"; readonly pickupAddressId: string; readonly pickupName: string }
  | { readonly method: "delivery"; readonly address: EventDeliveryAddressFields };

/** @throws {InvalidEventOrderError} le point, son nom ou un champ de l'adresse manque. */
export function checkedFulfillment(fulfillment: EventFulfillment): EventFulfillment {
  if (fulfillment.method === "delivery") {
    return { method: "delivery", address: EventDeliveryAddress.of(fulfillment.address) };
  }
  return {
    method: "pickup",
    pickupAddressId: required(fulfillment.pickupAddressId, "le point de retrait"),
    pickupName: required(fulfillment.pickupName, "le nom du point de retrait"),
  };
}

function required(value: string, what: string): string {
  const trimmed = value.trim();
  if (trimmed === "") {
    throw new InvalidEventOrderError(`${what} manque`);
  }
  return trimmed;
}
