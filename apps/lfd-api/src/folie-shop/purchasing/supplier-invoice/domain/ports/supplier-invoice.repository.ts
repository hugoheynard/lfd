import type { SupplierInvoice } from "../entities/supplier-invoice.js";

/** Le port d'**écriture** de la facture : il rend l'agrégat et le reprend en entier. */
export abstract class SupplierInvoiceRepository {
  /** Verrouille la facture jusqu'à la fin de l'unité de travail. */
  abstract load(id: string): Promise<SupplierInvoice | null>;

  /** @throws {InvoiceNumberTakenError} la base refuse un numéro déjà saisi pour ce fournisseur. */
  abstract save(invoice: SupplierInvoice): Promise<void>;
}
