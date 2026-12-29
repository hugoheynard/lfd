import type { EventLinkedOrder } from "../../../channels/commerce/index.js";
import { KnownLinkedOrders } from "../../../event/application/commands/__tests__/commerce-doubles.js";
import {
  ambient,
  InMemoryEventRepository,
} from "../../../event/application/commands/__tests__/event-doubles.js";
import type { Event } from "../../../event/domain/entities/event.js";
import { AT, day, declaredEvent } from "../../../event/domain/entities/__tests__/event-fixtures.js";
import { ADDRESS } from "../../../event/domain/value-objects/__tests__/order-terms-fixtures.js";
import { EventContact } from "../../../event/domain/value-objects/event-contact.js";
import type { PurchaseOrderState } from "../../../purchase-order/domain/entities/purchase-order.js";
import {
  PurchaseOrderReader,
  type PurchaseOrderWithHistory,
} from "../../../purchase-order/domain/ports/purchase-order.reader.js";
import { SuppliedPurchaseOrders } from "../services/supplied-purchase-orders.js";
import { SupplySubjects } from "../services/supply-subjects.js";
import { InMemorySupplyOrders } from "./supply-doubles.js";

export const DAY = "2026-12-05";
const GESTURE = { by: "staff_1", at: AT };

/** Le Réveillon de Mme Roy, son buffet livré, organisé par un restaurant. */
export function suppliedEvent(): Event {
  const event = declaredEvent("Réveillon", DAY);
  const contact = EventContact.of({ name: "Mme Roy", phone: "06 01 02 03 04", email: null });
  event.setContact(contact, "staff_1", AT);
  const fulfillment = { method: "delivery", address: ADDRESS } as const;
  event.addOrder("o1", { name: "Buffet", day: day(DAY), time: "17:30", fulfillment }, GESTURE);
  return event;
}

/** Le bon en vigueur de l'atelier pour ce buffet. */
export function workshopOrder(over: Partial<PurchaseOrderState> = {}): PurchaseOrderWithHistory {
  const order: PurchaseOrderState = {
    id: "bon_1",
    orderId: "o1",
    supplierId: "atelier",
    number: "BC-2026-0001",
    version: 1,
    status: "issued",
    content: {
      eventName: "Réveillon",
      organizerName: "Restaurant",
      orderName: "Buffet",
      day: DAY,
      time: "17:30",
      handover: { method: "delivery" },
      supplierName: "LFC",
      lines: [
        {
          lineId: "l1",
          section: null,
          label: "Croissant",
          item: { kind: "article", sku: "VIE-001", saleUnit: "piece" },
          quantity: 12,
          note: null,
        },
      ],
    },
    recipient: { kind: "none" },
    issuedBy: "staff_1",
    issuedAt: AT,
    closedBy: null,
    closedAt: null,
    ...over,
  };
  return { order, previous: null, latestVersion: order.version, supplierKind: "workshop" };
}

/** Les bons donnés d'avance, tous de `evt_1`. */
class KnownPurchaseOrders extends PurchaseOrderReader {
  constructor(private readonly known: readonly PurchaseOrderWithHistory[]) {
    super();
  }

  find(eventId: string, purchaseOrderId: string): Promise<PurchaseOrderWithHistory | null> {
    const found = this.known.find(({ order }) => order.id === purchaseOrderId);
    return Promise.resolve(eventId === "evt_1" ? (found ?? null) : null);
  }
}

/** Les événements qui jugent et rattachent, montés sur des doubles. */
export function supplyScene(
  options: {
    readonly purchaseOrders?: readonly PurchaseOrderWithHistory[];
    readonly linked?: readonly EventLinkedOrder[];
  } = {},
) {
  const { purchaseOrders = [workshopOrder()], linked = [] } = options;
  const events = new InMemoryEventRepository();
  const event = suppliedEvent();
  events.saved.set(event.id, event);
  events.saved.set("evt_2", declaredEvent("Ailleurs"));
  const files = new InMemorySupplyOrders();
  const subjects = new SupplySubjects(
    events,
    new KnownPurchaseOrders(purchaseOrders),
    files,
    new KnownLinkedOrders(linked),
  );
  const { ids, clock } = ambient();
  return { event, files, subjects, port: new SuppliedPurchaseOrders(subjects, files, ids, clock) };
}
