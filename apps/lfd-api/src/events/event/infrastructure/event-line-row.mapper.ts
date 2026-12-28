import type { EventLineView } from "@lfd/backoffice-contracts";

import type { EventLine } from "../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../platform/database/json-columns.js";
import {
  EVENT_SALE_UNITS,
  type EventLineItem,
  type EventLineState,
  type EventSaleUnit,
} from "../domain/entities/event-line.js";

/** Une ligne de `events.event_line`. */
export type EventLineRow = EventLine;

/** La même, avec le nom d'aujourd'hui de son fournisseur. */
export type EventLineViewRow = EventLineRow & {
  readonly supplier: { readonly name: string } | null;
};

/** Ligne → état. */
export function eventLineStateFromRow(row: EventLineRow): EventLineState {
  return {
    id: row.id,
    position: row.position,
    section: row.section,
    label: row.label,
    item: itemFromRow(row),
    quantity: row.quantity,
    note: row.note,
    incomplete: row.incomplete,
    supplierId: row.supplierId,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
  };
}

/** Ligne → ce que la lecture sert, sans rejouer de règle. */
export function eventLineViewFromRow(row: EventLineViewRow): EventLineView {
  return {
    id: row.id,
    section: row.section,
    label: row.label,
    sku: row.sku,
    saleUnit: row.saleUnit === null ? null : saleUnitFrom(row.saleUnit),
    quantity: row.quantity,
    unit: row.unit,
    note: row.note,
    incomplete: row.incomplete,
    supplierId: row.supplierId,
    supplierName: row.supplier?.name ?? null,
  };
}

function itemFromRow(row: EventLineRow): EventLineItem {
  if (row.sku !== null && row.saleUnit !== null) {
    return { kind: "article", sku: row.sku, saleUnit: saleUnitFrom(row.saleUnit) };
  }
  if (row.sku === null && row.unit !== null) {
    return { kind: "free", unit: row.unit };
  }
  throw new CorruptedRecordError("event_line.sku");
}

function saleUnitFrom(value: string): EventSaleUnit {
  const known = EVENT_SALE_UNITS.find((unit) => unit === value);
  if (known === undefined) {
    throw new CorruptedRecordError("event_line.sale_unit");
  }
  return known;
}
