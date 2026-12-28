import type { EventOrder } from "../../../event/domain/entities/event-order.js";
import type { Event } from "../../../event/domain/entities/event.js";
import type { PurchaseOrderSource } from "../../domain/services/purchase-order-draft.js";

/** L'événement chargé, tel que le bon d'un fournisseur le lit. */
export function sourceFromEvent(
  event: Event,
  order: EventOrder,
  supplier: PurchaseOrderSource["supplier"],
  organizerName: string | null,
): PurchaseOrderSource {
  return {
    eventName: event.name.value,
    organizerName,
    order: order.snapshot,
    orderSavedAt: order.snapshot.updatedAt,
    lines: order.lines.active.map(({ snapshot }) => snapshot),
    contact: event.contact?.contact ?? null,
    companyName: event.orderTerms?.terms.companyName ?? null,
    supplier,
  };
}
