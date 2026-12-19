/** Une commande dont la facture attend d'être reprise. */
export interface InvoiceRefusalRow {
  readonly purchaseId: string;
  readonly buyerName: string;
  readonly totalCents: number;
  readonly paidAt: Date | null;
  readonly reasons: readonly string[];
  readonly attempts: number;
  readonly refusedAt: Date;
}

/**
 * **« Factures à reprendre »** (`plan-e5.md`, § 12.5) : les commandes d'un
 * événement dont l'émission a été refusée et n'est pas résolue, le plus
 * ancien refus d'abord. Le mur est dans la requête.
 */
export abstract class InvoiceRefusalsReader {
  abstract ofEvent(legalEntityId: string, eventId: string): Promise<readonly InvoiceRefusalRow[]>;
}
