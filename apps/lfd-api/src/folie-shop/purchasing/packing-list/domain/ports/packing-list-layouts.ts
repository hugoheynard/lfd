import type { PackingListLayout } from "../value-objects/packing-list-layout.js";

/** Les colonnes retenues par fournisseur (`plan-stock.md`, § 4.4 bis). */
export abstract class PackingListLayouts {
  /** `null` : jamais désignées. */
  abstract of(supplierId: string): Promise<PackingListLayout | null>;

  abstract keep(supplierId: string, layout: PackingListLayout): Promise<void>;
}
