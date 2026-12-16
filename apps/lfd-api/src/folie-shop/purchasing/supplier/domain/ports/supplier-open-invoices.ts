/**
 * Les factures en brouillon d'un fournisseur, que son archivage doit nommer
 * (`plan-stock.md`, § 4.1, § 4.7). Étroit (ISP).
 */
export abstract class SupplierOpenInvoices {
  /** Leurs numéros, dans l'ordre. */
  abstract numbersOf(supplierId: string): Promise<readonly string[]>;
}
