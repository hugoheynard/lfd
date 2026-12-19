import type { PurchaseSnapshot } from "../purchase.js";

/** **Une commande, en lecture**, sans verrou : ce qu'un geste lit avant de prendre ses verrous. */
export abstract class PurchaseReader {
  abstract byId(purchaseId: string): Promise<PurchaseSnapshot | null>;

  /** La commande d'une sélection ; `null` : elle n'a jamais été payée. */
  abstract ofSelection(selectionId: string): Promise<PurchaseSnapshot | null>;
}
