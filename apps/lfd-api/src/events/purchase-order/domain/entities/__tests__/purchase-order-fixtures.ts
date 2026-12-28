import type { EventLineState } from "../../../../event/domain/entities/event-line.js";
import { AT, day } from "../../../../event/domain/entities/__tests__/event-fixtures.js";
import { ADDRESS } from "../../../../event/domain/value-objects/__tests__/order-terms-fixtures.js";
import type { PurchaseOrderSource } from "../../services/purchase-order-draft.js";
import type { PurchaseOrderIssue } from "../purchase-order-file.js";

export const CONTACT = { name: "Mme Roy", phone: "06 01 02 03 04" };
export const GESTURE = { by: "staff_1", at: AT };

/** Une ligne en vigueur de la cuisine. */
export function heldLine(over: Partial<EventLineState> = {}): EventLineState {
  return {
    id: "l1",
    position: 0,
    section: "Buffet",
    label: "Mini pizzas",
    item: { kind: "free", unit: "pièce" },
    quantity: 4,
    note: null,
    incomplete: false,
    supplierId: "cuisine",
    updatedBy: "staff_1",
    updatedAt: AT,
    archivedAt: null,
    ...over,
  };
}

/** Un buffet livré chez une personne, vu depuis la cuisine. */
export function source(over: Partial<PurchaseOrderSource> = {}): PurchaseOrderSource {
  return {
    eventName: "Réveillon",
    organizerName: "Restaurant",
    order: {
      name: "Buffet",
      day: day("2026-12-31"),
      time: "17:30",
      fulfillment: { method: "delivery", address: ADDRESS },
    },
    orderSavedAt: AT,
    lines: [heldLine()],
    contact: CONTACT,
    companyName: null,
    supplier: { id: "cuisine", name: "Cuisine" },
    ...over,
  };
}

export function issuing(over: Partial<PurchaseOrderIssue> = {}): PurchaseOrderIssue {
  return {
    id: "bon_1",
    newNumber: "BC-2026-0001",
    source: source(),
    linesRevision: 1,
    expectedLinesRevision: 1,
    ...over,
  };
}
