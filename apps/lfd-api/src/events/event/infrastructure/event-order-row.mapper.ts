import { billingAddressPayloadSchema } from "@lfd/contracts";

import {
  Prisma,
  type EventOrder as EventOrderRow,
} from "../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../platform/database/json-columns.js";
import type { EventOrderRecord, EventOrderState } from "../domain/entities/event-order.js";
import type { EventOrderDetailRecord } from "../domain/ports/event.reader.js";
import { EventDate } from "../domain/value-objects/event-date.js";
import type { HeldFulfillment } from "../domain/value-objects/event-fulfillment.js";
import {
  type PurchaseOrderViewRow,
  purchaseOrderViews,
} from "../../purchase-order/infrastructure/purchase-order-view.js";
import {
  type EventLineRow,
  type EventLineViewRow,
  eventLineStateFromRow,
  eventLineViewFromRow,
} from "./event-line-row.mapper.js";

/** Ligne → état, ses lignes comprises ; l'entité revalide. */
export function eventOrderRecordFromRow(
  row: EventOrderRow & { readonly lines: readonly EventLineRow[] },
): EventOrderRecord {
  return {
    id: row.id,
    name: row.name,
    day: EventDate.fromUtcDate(row.serviceDay),
    time: row.serviceTime,
    fulfillment: fulfillmentFromRow(row),
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
    linesRevision: row.linesRevision,
    lines: row.lines.map(eventLineStateFromRow),
  };
}

/** Ce que les bons d'une commande lisent de l'événement qui la porte. */
export interface EventOrderSetting {
  readonly eventName: string;
  readonly contact: { readonly name: string; readonly phone: string | null } | null;
  readonly companyName: string | null;
  readonly organizerName: string | null;
}

interface SupplyLinkRow {
  readonly orderId: string;
  readonly purchaseOrderId: string;
  readonly purchaseOrder: { readonly version: number };
}

function supplyLinkFromRow(row: SupplyLinkRow | undefined): EventOrderDetailRecord["supplyLink"] {
  return row === undefined
    ? null
    : {
        orderId: row.orderId,
        purchaseOrderId: row.purchaseOrderId,
        purchaseOrderVersion: row.purchaseOrder.version,
      };
}

/** Ligne → ce que la lecture sert, sans rejouer de règle. */
export function eventOrderViewFromRow(
  row: EventOrderRow & {
    readonly lines: readonly EventLineViewRow[];
    readonly purchaseOrders: readonly PurchaseOrderViewRow[];
    /** Le dernier lien vers l'atelier, ou rien. */
    readonly supplyOrders: readonly SupplyLinkRow[];
  },
  setting: EventOrderSetting,
): EventOrderDetailRecord {
  const day = EventDate.fromUtcDate(row.serviceDay);
  const fulfillment = fulfillmentFromRow(row);
  const order = { name: row.name, day, time: row.serviceTime, fulfillment };
  return {
    id: row.id,
    name: row.name,
    day: day.value,
    time: row.serviceTime,
    fulfillment:
      fulfillment.method === "pickup"
        ? fulfillment
        : { method: "delivery", address: fulfillment.address },
    lines: row.lines.map(eventLineViewFromRow),
    linesRevision: row.linesRevision,
    purchaseOrders: purchaseOrderViews(row.purchaseOrders, {
      ...setting,
      order,
      orderSavedAt: row.updatedAt,
      lines: row.lines.map(eventLineStateFromRow),
    }),
    supplyLink: supplyLinkFromRow(row.supplyOrders[0]),
  };
}

/**
 * État → colonnes ; celles de l'autre acheminement se vident. `lines_revision` n'y
 * est pas : modifier une commande ne touche pas à ses lignes.
 */
export function eventOrderColumns(state: EventOrderState) {
  return {
    name: state.name,
    serviceDay: state.day.toUtcDate(),
    serviceTime: state.time,
    ...fulfillmentColumns(state.fulfillment),
    updatedBy: state.updatedBy,
    updatedAt: state.updatedAt,
    archivedAt: state.archivedAt,
  };
}

function fulfillmentColumns(fulfillment: HeldFulfillment) {
  return fulfillment.method === "pickup"
    ? {
        method: fulfillment.method,
        pickupAddressId: fulfillment.pickupAddressId,
        pickupName: fulfillment.pickupName,
        // `DbNull` est l'ABSENCE d'adresse, pas un `null` JSON (CHECK en base).
        deliveryAddress: Prisma.DbNull,
        addressErasedAt: null,
      }
    : {
        method: fulfillment.method,
        pickupAddressId: null,
        pickupName: null,
        ...(fulfillment.address === null
          ? { deliveryAddress: Prisma.DbNull, addressErasedAt: fulfillment.erasedAt }
          : { deliveryAddress: { ...fulfillment.address }, addressErasedAt: null }),
      };
}

function fulfillmentFromRow(row: EventOrderRow): HeldFulfillment {
  if (row.method === "pickup" && row.pickupAddressId !== null && row.pickupName !== null) {
    return {
      method: "pickup",
      pickupAddressId: row.pickupAddressId,
      pickupName: row.pickupName,
    };
  }
  if (row.method === "delivery" && row.deliveryAddress !== null) {
    return {
      method: "delivery",
      address: billingAddressPayloadSchema.parse(row.deliveryAddress),
    };
  }
  if (row.method === "delivery" && row.addressErasedAt !== null) {
    return { method: "delivery", address: null, erasedAt: row.addressErasedAt };
  }
  throw new CorruptedRecordError("event_order.method");
}
