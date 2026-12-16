/** Les pièces que des factures **validées** couvrent déjà, par article de commande (§ 4.7). */
export abstract class ValidatedInvoicePieces {
  /** Un article jamais facturé n'a pas d'entrée. */
  abstract piecesOf(orderItemIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
}
