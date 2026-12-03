import type { InvoiceRecord } from "./invoice-record.js";

/**
 * **La suite des pièces d'une société pour une année** — la séquence sans
 * trou que la loi impose, dans l'ordre des rangs.
 */
export abstract class EntityYearInvoices {
  abstract of(legalEntityId: string, year: number): Promise<readonly InvoiceRecord[]>;
}
