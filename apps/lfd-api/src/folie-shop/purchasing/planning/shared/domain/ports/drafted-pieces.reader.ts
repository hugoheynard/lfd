/** Les pièces que des brouillons de commande fournisseur prévoient déjà, par lot de SKU. */
export abstract class DraftedPiecesReader {
  /** Un SKU dans aucun brouillon n'a pas d'entrée. */
  abstract draftedOf(skus: readonly string[]): Promise<ReadonlyMap<string, number>>;
}
