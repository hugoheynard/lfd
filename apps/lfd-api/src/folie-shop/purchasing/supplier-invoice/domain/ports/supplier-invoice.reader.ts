import type {
  SupplierInvoiceSnapshot,
  SupplierInvoiceStatus,
} from "../entities/supplier-invoice.js";

/** Une facture telle qu'elle est écrite, avec le nom de son fournisseur. */
export interface StoredSupplierInvoice extends SupplierInvoiceSnapshot {
  readonly supplierName: string;
}

/** Une facture dans la liste. */
export interface SupplierInvoiceSummary {
  readonly id: string;
  readonly supplierId: string;
  readonly supplierName: string;
  readonly number: string;
  readonly issuedOn: string;
  readonly currencyCode: string;
  readonly status: SupplierInvoiceStatus;
  readonly pieces: number;
  /** Pièces × prix, en unité mineure de la devise. */
  readonly totalMinor: number;
}

/** Le port de **lecture** des factures, distinct du dépôt (ISP) : il ne verrouille rien. */
export abstract class SupplierInvoiceReader {
  /** Les factures d'un état, la plus récente d'abord. */
  abstract list(status: SupplierInvoiceStatus): Promise<readonly SupplierInvoiceSummary[]>;

  abstract one(id: string): Promise<StoredSupplierInvoice | null>;
}
