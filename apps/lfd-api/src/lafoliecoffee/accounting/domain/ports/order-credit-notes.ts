/**
 * Les avoirs que la facture d'une commande doit à ses remboursements. À appeler
 * sous le verrou de la commande.
 */
export abstract class OrderCreditNotes {
  /** @returns le nombre d'avoirs émis ; `0` sans facture. */
  abstract reconcile(orderId: string): Promise<number>;
}
