import type { CounterParticularSettlement } from "@lfd/backoffice-contracts";

import type {
  EventPurchaseOrders,
  EventSupplyRequest,
} from "../../../../events/channels/commerce/index.js";
import { EventOrderNotPermittedError } from "../../domain/errors/event-order-errors.js";
import { ORDINARY_STAFF_PLACEMENT, type StaffPlacementBinding } from "./staff-order-placement.js";

/** Ce que la saisie du comptoir dit de son règlement et de son jour. */
interface CounterEntry {
  readonly settlement?: CounterParticularSettlement | undefined;
  readonly requestedDeliveryDate: string;
}

/**
 * Le bon d'où part la commande, ou `null` : toute autre saisie du comptoir.
 * `billed_outside` n'existe qu'avec lui, le contrat le tient.
 */
export function eventSupplyOf(entry: CounterEntry): EventSupplyRequest | null {
  const { settlement } = entry;
  return settlement?.venue === "billed_outside"
    ? {
        eventId: settlement.eventId,
        purchaseOrderId: settlement.eventPurchaseOrderId,
        day: entry.requestedDeliveryDate,
      }
    : null;
}

/**
 * Commander pour un événement demande le droit de le modifier, en plus de celui de
 * saisir une commande. Se juge avant toute intention scellée, comme `ensureMayOffer`.
 *
 * @throws {EventOrderNotPermittedError} une commande d'événement sans ce droit.
 */
export function ensureMayOrderForEvent(
  supply: EventSupplyRequest | null,
  mayOrderForEvent: boolean,
): void {
  if (supply !== null && !mayOrderForEvent) {
    throw new EventOrderNotPermittedError();
  }
}

/** Rattache la commande à son bon, dans la transaction qui l'écrit. */
export function eventSupplyBinding(
  purchaseOrders: Pick<EventPurchaseOrders, "attach">,
  supply: EventSupplyRequest | null,
  staffUserId: string,
): StaffPlacementBinding {
  return supply === null
    ? ORDINARY_STAFF_PLACEMENT
    : {
        ...ORDINARY_STAFF_PLACEMENT,
        afterPlace: (placed) =>
          purchaseOrders.attach({ ...supply, orderId: placed.id, staffUserId }),
      };
}
