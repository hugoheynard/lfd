import type { PurchaseOrderLine } from "../domain/entities/purchase-order-line.js";

/** Le détail du fait `line_added` : la ligne, développée en pièces par SKU, sans son prix. */
export function lineAddedDetail(line: PurchaseOrderLine): Readonly<Record<string, unknown>> {
  return {
    lineId: line.id,
    packId: line.packId,
    packCount: line.packCount,
    items: line.items.map((item) => ({ sku: item.sku, pieces: item.pieces })),
  };
}
