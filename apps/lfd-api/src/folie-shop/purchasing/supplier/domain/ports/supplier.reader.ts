import type { PurchasingStatus, SupplierSnapshot } from "../entities/supplier.js";

/** Un fournisseur tel que l'écran des achats le lit. */
export type SupplierView = SupplierSnapshot;

/** Le port de **lecture** des fournisseurs, distinct du dépôt (ISP). */
export abstract class SupplierReader {
  /** Les fournisseurs d'un statut, par nom. */
  abstract list(status: PurchasingStatus): Promise<readonly SupplierView[]>;

  abstract one(id: string): Promise<SupplierView | null>;
}
