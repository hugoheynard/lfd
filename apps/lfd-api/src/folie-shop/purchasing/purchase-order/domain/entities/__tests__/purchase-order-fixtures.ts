import { addDays } from "@lfd/contracts";

import { SupplierPack } from "../../../../supplier-pack/domain/entities/supplier-pack.js";
import { declaredSupplier } from "../../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import type { Supplier } from "../../../../supplier/domain/entities/supplier.js";
import { PurchaseOrder, type PurchaseOrderDraft } from "../purchase-order.js";

/** Un jour de Paris quelconque : les dates ne sont comparées qu'entre elles, jamais à l'horloge. */
export const TODAY = addDays("2000-01-01", 0);
export const DRAFTED_AT = new Date(0);
export const ACTIVE = { active: true } as const;

export const STANDINGS = new Map([
  ["TEE-S", ACTIVE],
  ["TEE-M", ACTIVE],
  ["TEE-L", ACTIVE],
  ["MUG", ACTIVE],
]);

export function draftOrder(overrides: Partial<PurchaseOrderDraft> = {}): PurchaseOrder {
  return PurchaseOrder.draft({
    id: "po-1",
    reference: "PO-2000-0001",
    supplier: declaredSupplier(),
    destination: { id: "wh-1", name: "Entrepôt de Lyon" },
    estimatedArrivalOn: null,
    supplierReference: null,
    today: TODAY,
    draftedAt: DRAFTED_AT,
    ...overrides,
  });
}

export function assortment(supplier: Supplier = declaredSupplier(), id = "pk-1"): SupplierPack {
  return SupplierPack.declare({
    id,
    supplier,
    reference: "ASSORT-TEE",
    barcode: null,
    lines: [
      { sku: "TEE-S", pieces: 1 },
      { sku: "TEE-M", pieces: 2 },
      { sku: "TEE-L", pieces: 2 },
    ],
    standings: STANDINGS,
  });
}

/** Un générateur d'identifiants de pièces, prévisible. */
export function itemIds(prefix = "it"): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `${prefix}-${next}`;
  };
}
