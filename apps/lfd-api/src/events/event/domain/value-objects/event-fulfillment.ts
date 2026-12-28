import { InvalidEventOrderError } from "../errors/event-order-errors.js";
import { EventDeliveryAddress, type EventDeliveryAddressFields } from "./event-delivery-address.js";

/** Le retrait à un point, ou la livraison à une adresse : jamais les deux. */
export type EventFulfillment =
  | { readonly method: "pickup"; readonly pickupAddressId: string; readonly pickupName: string }
  | { readonly method: "delivery"; readonly address: EventDeliveryAddressFields };

/** Une livraison dont l'adresse a été effacée avec la personne : à ressaisir pour livrer. */
export interface ErasedDelivery {
  readonly method: "delivery";
  readonly address: null;
  readonly erasedAt: Date;
}

/** L'acheminement gardé : une adresse saisie, ou l'instant où elle a été effacée. */
export type HeldFulfillment = EventFulfillment | ErasedDelivery;

/** @throws {InvalidEventOrderError} le point, son nom ou un champ de l'adresse manque. */
export function checkedFulfillment(fulfillment: HeldFulfillment): HeldFulfillment {
  if (fulfillment.method === "delivery") {
    if (fulfillment.address === null) {
      return fulfillment;
    }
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
