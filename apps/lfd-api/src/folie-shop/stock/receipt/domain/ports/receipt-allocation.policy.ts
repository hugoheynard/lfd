/** Les pièces bonnes qui viennent d'entrer, par SKU. */
export interface EnteredPieces {
  readonly sku: string;
  readonly pieces: number;
}

/** Ce qu'une réception vient de faire entrer, et où. */
export interface ReceiptAllocation {
  readonly receiptId: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly items: readonly EnteredPieces[];
}

/** Une réception écrite au stock et connue des achats. */
export interface ReviewedReceipt {
  readonly id: string;
  /** Le numéro de son conteneur. */
  readonly reference: string;
  readonly warehouseId: string;
  /** Tous ses articles, ceux dont rien n'est arrivé compris. */
  readonly skus: readonly string[];
}

/**
 * **Ce qu'une réception sert en premier** (`plan-stock.md`, § 7.2) : les
 * précommandes. Appelée dans la transaction de la validation, pour que rien ne
 * s'intercale entre l'arrivée des pièces et leur affectation.
 */
export abstract class ReceiptAllocationPolicy {
  /** Juste après l'entrée au stock : elle tient la valeur de ces articles. */
  abstract allocate(entered: ReceiptAllocation): Promise<void>;

  /**
   * Une fois que les achats savent ce qui est arrivé : signale ce que la
   * réception n'a pas pu servir. Une politique qui ne promet rien n'a rien à dire.
   */
  review(_receipt: ReviewedReceipt): Promise<void> {
    return Promise.resolve();
  }
}
