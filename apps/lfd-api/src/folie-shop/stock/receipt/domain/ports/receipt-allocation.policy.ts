/** Les pièces bonnes qui viennent d'entrer, par SKU. */
export interface EnteredPieces {
  readonly sku: string;
  readonly pieces: number;
}

/**
 * **Ce qu'une réception sert en premier** (`plan-stock.md`, § 7.2) : appelée
 * dans la transaction de la validation, après l'entrée au stock, pour que
 * rien ne s'intercale entre l'arrivée des pièces et leur affectation.
 *
 * La précommande l'implémentera. D'ici là, {@link NoReceiptAllocation} laisse
 * tout à l'entrepôt.
 */
export abstract class ReceiptAllocationPolicy {
  abstract allocate(entered: {
    readonly receiptId: string;
    readonly warehouseId: string;
    readonly binId: string;
    readonly items: readonly EnteredPieces[];
  }): Promise<void>;
}

/** Aucune promesse à servir : les pièces restent à l'entrepôt. */
export class NoReceiptAllocation extends ReceiptAllocationPolicy {
  allocate(): Promise<void> {
    return Promise.resolve();
  }
}
