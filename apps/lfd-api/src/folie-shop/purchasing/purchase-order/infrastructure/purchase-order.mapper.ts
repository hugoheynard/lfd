import type {
  FolieShopPurchaseOrder as OrderRow,
  FolieShopPurchaseOrderItem as ItemRow,
  FolieShopPurchaseOrderLine as LineRow,
} from "../../../../platform/database/client/client.js";
import type { PurchaseOrderSnapshot } from "../domain/entities/purchase-order.js";
import type { PurchaseOrderLine } from "../domain/entities/purchase-order-line.js";

export type LineWithItems = LineRow & { readonly items: readonly ItemRow[] };
export type OrderWithLines = OrderRow & { readonly lines: readonly LineWithItems[] };

/** Ce que l'adaptateur joint à chaque lecture d'une commande : ses lignes et leurs pièces. */
export const ORDER_LINES_INCLUDE = { lines: { include: { items: true } } } as const;

/** Une date `@db.Date` se lit en UTC : c'est un jour, pas un instant. */
export function dayOf(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** Un jour `AAAA-MM-JJ` vers la colonne `@db.Date`, à minuit UTC. */
export function dateColumnOf(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/** Ligne → instantané de la commande, lignes par rang, pièces par SKU. */
export function toSnapshot(row: OrderWithLines): PurchaseOrderSnapshot {
  return {
    id: row.id,
    reference: row.reference,
    supplierId: row.supplierId,
    supplierReference: row.supplierReference,
    currencyCode: row.currencyCode,
    destinationLocationId: row.destinationLocationId,
    estimatedArrivalOn: dayOf(row.estimatedArrivalOn),
    status: row.status,
    draftedAt: row.draftedAt,
    placedAt: row.placedAt,
    seasonId: row.seasonId,
    lines: [...row.lines].sort((a, b) => a.position - b.position).map(toLine),
  };
}

function toLine(row: LineWithItems): PurchaseOrderLine {
  return {
    id: row.id,
    position: row.position,
    packId: row.packId,
    packCount: row.packCount,
    unitPriceMinor: row.unitPriceMinor,
    items: [...row.items]
      .sort((a, b) => a.itemRef.localeCompare(b.itemRef))
      .map((item) => ({ id: item.id, sku: item.itemRef, pieces: item.pieces })),
  };
}
