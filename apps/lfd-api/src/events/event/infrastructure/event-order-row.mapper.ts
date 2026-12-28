import type { EventOrderView } from "@lfd/backoffice-contracts";
import { billingAddressPayloadSchema } from "@lfd/contracts";

import {
  Prisma,
  type EventOrder as EventOrderRow,
} from "../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../platform/database/json-columns.js";
import type { EventOrderRecord, EventOrderState } from "../domain/entities/event-order.js";
import { EventDate } from "../domain/value-objects/event-date.js";
import type { EventFulfillment } from "../domain/value-objects/event-fulfillment.js";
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

/** Ligne → ce que la lecture sert, sans rejouer de règle. */
export function eventOrderViewFromRow(
  row: EventOrderRow & { readonly lines: readonly EventLineViewRow[] },
): EventOrderView {
  return {
    id: row.id,
    name: row.name,
    day: EventDate.fromUtcDate(row.serviceDay).value,
    time: row.serviceTime,
    fulfillment: fulfillmentFromRow(row),
    lines: row.lines.map(eventLineViewFromRow),
    linesRevision: row.linesRevision,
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

function fulfillmentColumns(fulfillment: EventFulfillment) {
  return fulfillment.method === "pickup"
    ? {
        method: fulfillment.method,
        pickupAddressId: fulfillment.pickupAddressId,
        pickupName: fulfillment.pickupName,
        // `DbNull` est l'ABSENCE d'adresse, pas un `null` JSON (CHECK en base).
        deliveryAddress: Prisma.DbNull,
      }
    : {
        method: fulfillment.method,
        pickupAddressId: null,
        pickupName: null,
        deliveryAddress: { ...fulfillment.address },
      };
}

function fulfillmentFromRow(row: EventOrderRow): EventFulfillment {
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
  throw new CorruptedRecordError("event_order.method");
}
