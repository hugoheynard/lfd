import type {
  FolieShopSupplierPack as PackRow,
  FolieShopSupplierPackLine as PackLineRow,
} from "../../../../platform/database/client/client.js";
import type { SupplierPackSnapshot } from "../domain/entities/supplier-pack.js";

export type PackWithLines = PackRow & { readonly lines: readonly PackLineRow[] };

/** Ligne → instantané du carton, contenu rangé par SKU. */
export function toSnapshot(row: PackWithLines): SupplierPackSnapshot {
  return {
    id: row.id,
    supplierId: row.supplierId,
    reference: row.reference,
    barcode: row.barcode,
    status: row.status,
    lines: [...row.lines]
      .sort((a, b) => a.itemRef.localeCompare(b.itemRef))
      .map((line) => ({ sku: line.itemRef, pieces: line.pieces })),
  };
}
