import type { Invoice } from "../entities/invoice.js";

/** Une facture et les avoirs déjà émis sur elle, dans l'ordre des numéros. */
export interface CreditableInvoice {
  readonly invoice: Invoice;
  readonly creditNotes: readonly Invoice[];
}

/**
 * **Ce qu'un avoir lit avant de s'émettre** : la facture corrigée et ses
 * avoirs, en une requête. Relu une seconde fois APRÈS la prise du numéro,
 * qui sérialise les émissions d'une entité : deux avoirs concurrents sur la
 * même facture ne voient jamais le même reste.
 */
export abstract class CreditableInvoiceReader {
  /** La pièce et ses avoirs ; `null` si la pièce n'existe pas. */
  abstract withCreditNotes(invoiceId: string): Promise<CreditableInvoice | null>;
}
