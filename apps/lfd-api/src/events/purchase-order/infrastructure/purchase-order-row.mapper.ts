import { billingAddressPayloadSchema } from "@lfd/contracts";
import { z } from "zod";

import {
  Prisma,
  type EventPurchaseOrder as PurchaseOrderRow,
} from "../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../platform/database/json-columns.js";
import { EVENT_SALE_UNITS } from "../../event/domain/entities/event-line.js";
import {
  PURCHASE_ORDER_STATUSES,
  type PurchaseOrderState,
  type PurchaseOrderStatus,
} from "../domain/entities/purchase-order.js";
import type { PurchaseOrderContent } from "../domain/value-objects/purchase-order-content.js";
import type { PurchaseOrderRecipient } from "../domain/value-objects/purchase-order-recipient.js";

export type { PurchaseOrderRow };

/** La forme écrite aujourd'hui. Une forme neuve prend le numéro suivant et garde celle-ci lisible. */
const CONTENT_SCHEMA_VERSION = 1;

const itemSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("article"),
    sku: z.string(),
    saleUnit: z.enum(EVENT_SALE_UNITS),
  }),
  z.strictObject({ kind: z.literal("free"), unit: z.string() }),
]);

/** Strict : une clé de trop dirait qu'une personne s'est glissée dans ce qui ne s'efface pas. */
const contentSchema = z.strictObject({
  schema: z.literal(CONTENT_SCHEMA_VERSION),
  eventName: z.string(),
  // Absent des bons figés avant que l'événement ait un organisateur.
  organizerName: z.string().nullable().default(null),
  orderName: z.string(),
  day: z.string(),
  time: z.string(),
  handover: z.discriminatedUnion("method", [
    z.strictObject({ method: z.literal("pickup"), pickupName: z.string() }),
    z.strictObject({ method: z.literal("delivery") }),
  ]),
  supplierName: z.string(),
  lines: z.array(
    z.strictObject({
      lineId: z.string(),
      section: z.string().nullable(),
      label: z.string(),
      item: itemSchema,
      quantity: z.number().int().positive(),
      note: z.string().nullable(),
    }),
  ),
});

/** Ligne → état. */
export function purchaseOrderStateFromRow(row: PurchaseOrderRow): PurchaseOrderState {
  return {
    id: row.id,
    orderId: row.orderId,
    supplierId: row.supplierId,
    number: row.number,
    version: row.version,
    status: statusFrom(row.status),
    content: contentFrom(row.content),
    recipient: recipientFrom(row),
    issuedBy: row.issuedBy,
    issuedAt: row.issuedAt,
    closedBy: row.closedBy,
    closedAt: row.closedAt,
  };
}

/** État → colonnes d'une version neuve. */
export function purchaseOrderColumns(state: PurchaseOrderState) {
  const { recipient } = state;
  const known = recipient.kind === "known" ? recipient : null;
  return {
    id: state.id,
    orderId: state.orderId,
    supplierId: state.supplierId,
    number: state.number,
    version: state.version,
    status: state.status,
    content: contentColumn(state.content),
    recipientName: known?.name ?? null,
    recipientPhone: known?.phone ?? null,
    // `DbNull` est l'ABSENCE d'adresse, pas un `null` JSON (CHECK en base).
    deliveryAddress: known === null ? Prisma.DbNull : { ...known.address },
    issuedBy: state.issuedBy,
    issuedAt: state.issuedAt,
  };
}

function contentColumn(content: PurchaseOrderContent) {
  return {
    schema: CONTENT_SCHEMA_VERSION,
    ...content,
    handover: { ...content.handover },
    lines: content.lines.map((line) => ({ ...line, item: { ...line.item } })),
  };
}

function contentFrom(value: unknown): PurchaseOrderContent {
  const parsed = contentSchema.safeParse(value);
  if (!parsed.success) {
    throw new CorruptedRecordError("purchase_order.content");
  }
  const { schema: _schema, ...content } = parsed.data;
  return content;
}

function recipientFrom(row: PurchaseOrderRow): PurchaseOrderRecipient {
  if (row.recipientErasedAt !== null) {
    return { kind: "erased", at: row.recipientErasedAt };
  }
  if (row.deliveryAddress === null) {
    return { kind: "none" };
  }
  const address = billingAddressPayloadSchema.safeParse(row.deliveryAddress);
  if (!address.success) {
    throw new CorruptedRecordError("purchase_order.delivery_address");
  }
  return {
    kind: "known",
    name: row.recipientName,
    phone: row.recipientPhone,
    address: address.data,
  };
}

function statusFrom(value: string): PurchaseOrderStatus {
  const known = PURCHASE_ORDER_STATUSES.find((status) => status === value);
  if (known === undefined) {
    throw new CorruptedRecordError("purchase_order.status");
  }
  return known;
}
