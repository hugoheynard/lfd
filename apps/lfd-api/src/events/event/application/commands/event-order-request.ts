import type { EventPickupPoints } from "../../../channels/commerce/index.js";
import type { EventOrderDetails } from "../../domain/entities/event-order.js";
import { EventPickupPointNotFoundError } from "../../domain/errors/event-order-errors.js";
import type { EventDeliveryAddressFields } from "../../domain/value-objects/event-delivery-address.js";
import { EventDate } from "../../domain/value-objects/event-date.js";
import type { EventFulfillment } from "../../domain/value-objects/event-fulfillment.js";

/** L'acheminement demandé : le nom du point ne se reçoit pas, il se lit. */
export type EventFulfillmentRequest =
  | { readonly method: "pickup"; readonly pickupAddressId: string }
  | { readonly method: "delivery"; readonly address: EventDeliveryAddressFields };

/** Une commande telle que l'écran l'envoie, à l'ajout comme à la modification. */
export interface EventOrderRequest {
  readonly name: string;
  /** `AAAA-MM-JJ`. */
  readonly day: string;
  readonly time: string | null;
  readonly fulfillment: EventFulfillmentRequest;
}

/**
 * La demande, avec le nom du point lu au commerce.
 *
 * @throws {EventPickupPointNotFoundError} le point ne se choisit pas, ou plus.
 */
export async function orderDetailsFrom(
  request: EventOrderRequest,
  points: EventPickupPoints,
): Promise<EventOrderDetails> {
  return {
    name: request.name,
    day: EventDate.fromString(request.day),
    time: request.time,
    fulfillment: await namedFulfillment(request.fulfillment, points),
  };
}

async function namedFulfillment(
  request: EventFulfillmentRequest,
  points: EventPickupPoints,
): Promise<EventFulfillment> {
  if (request.method === "delivery") {
    return request;
  }
  const pickupName = await points.nameOf(request.pickupAddressId);
  if (pickupName === null) {
    throw new EventPickupPointNotFoundError(request.pickupAddressId);
  }
  return { ...request, pickupName };
}
