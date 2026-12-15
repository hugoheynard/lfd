import type { PurchasingStatus } from "../../../supplier/domain/entities/supplier.js";
import type { SupplierPackSnapshot } from "../entities/supplier-pack.js";

/** Un carton tel que l'écran des achats le lit, contenu rangé par SKU. */
export type SupplierPackView = SupplierPackSnapshot;

/** Le port de **lecture** des cartons, distinct du dépôt (ISP). */
export abstract class SupplierPackReader {
  /** Les cartons d'un fournisseur et d'un statut, par référence. */
  abstract list(supplierId: string, status: PurchasingStatus): Promise<readonly SupplierPackView[]>;

  abstract one(id: string): Promise<SupplierPackView | null>;
}
