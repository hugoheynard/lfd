/**
 * Les retours ouverts d'un fournisseur — en brouillon, ou expédiés et pas
 * encore soldés — que son archivage doit nommer (`plan-stock.md`, § 4.8).
 * Étroit (ISP).
 */
export abstract class SupplierOpenReturns {
  /** Leurs numéros, dans l'ordre. */
  abstract referencesOf(supplierId: string): Promise<readonly string[]>;
}
