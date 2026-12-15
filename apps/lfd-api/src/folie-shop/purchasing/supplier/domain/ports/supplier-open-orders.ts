/**
 * Les commandes encore ouvertes d'un fournisseur — en brouillon ou passées —
 * que son archivage doit nommer (`plan-stock.md`, § 4.1). Étroit (ISP).
 */
export abstract class SupplierOpenOrders {
  /** Leurs références, dans l'ordre. */
  abstract referencesOf(supplierId: string): Promise<readonly string[]>;
}
