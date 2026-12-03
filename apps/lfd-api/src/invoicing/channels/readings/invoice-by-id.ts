import type { InvoiceRecord } from "./invoice-record.js";

/**
 * **Le corps entier d'une pièce** — pour qui la relit pour la montrer, la
 * rendre, l'envoyer ou la rapprocher. Le contrôle d'accès est à l'appelant.
 */
export abstract class InvoiceById {
  /** La pièce, ou `null` si elle n'existe pas. */
  abstract byId(invoiceId: string): Promise<InvoiceRecord | null>;

  /** Les pièces trouvées, dans l'ordre des numéros (année, rang). */
  abstract byIds(invoiceIds: readonly string[]): Promise<readonly InvoiceRecord[]>;
}
