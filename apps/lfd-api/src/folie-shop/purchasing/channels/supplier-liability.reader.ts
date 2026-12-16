/** Ce qu'un fournisseur nous a facturé et qu'on a validé, dans une devise. */
export interface SupplierLiability {
  readonly supplierId: string;
  readonly supplierName: string;
  readonly currencyCode: string;
  /** Le nombre de chiffres de l'unité mineure (ISO 4217). */
  readonly currencyExponent: number;
  readonly invoices: number;
  /** En unité mineure de la devise. */
  readonly invoicedMinor: bigint;
}

/**
 * **Ce qui est facturé et validé, par fournisseur et par devise**
 * (`plan-stock.md`, § 4.7, § 11), pour la comptabilité. Le système ne paie
 * rien : il ne dit pas ce qui a été réglé. Ni brouillon, ni facture annulée ou
 * contre-passée.
 */
export abstract class SupplierLiabilityReader {
  /** Par nom de fournisseur, puis par devise ; un fournisseur sans facture validée n'y est pas. */
  abstract validated(): Promise<readonly SupplierLiability[]>;
}
