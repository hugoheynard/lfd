import type { InvoiceCollectionStateName } from "../entities/invoice-collection.js";

/** Où en est le prélèvement d'une facture libre. */
export interface InvoiceCollectionStanding {
  readonly state: InvoiceCollectionStateName;
  /** `AAAA-MM-JJ` de son lot ; `null` hors d'un lot. */
  readonly batchCollectionDay: string | null;
  /** Un lot déposé l'a débitée, et la banque ne l'a pas renvoyée. */
  readonly debited: boolean;
}

/** Port de LECTURE, sans verrou : la fiche de la facture. */
export abstract class InvoiceCollectionStandingReader {
  /** `null` : elle n'est pas au prélèvement. */
  abstract of(invoiceId: string): Promise<InvoiceCollectionStanding | null>;
}
