/** Des pièces d'un article de commande entrées par une réception validée, abîmé compris. */
export interface ReceivedQuantity {
  readonly receiptId: string;
  readonly pieces: number;
}

/**
 * **Combien de pièces de ces articles de commande sont reçues, et par quelles
 * réceptions ?** (`plan-stock.md`, § 4.7, § 11) Les achats y confrontent ce
 * qu'une facture demande. Par lot, en une requête ; aucun montant n'en sort.
 */
export abstract class ReceivedQuantitiesReader {
  /**
   * Dans l'ordre des validations ; un article jamais reçu n'a pas d'entrée.
   * Une réception en cours de comptage n'y est pas.
   */
  abstract receivedOf(
    orderItemIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly ReceivedQuantity[]>>;
}
