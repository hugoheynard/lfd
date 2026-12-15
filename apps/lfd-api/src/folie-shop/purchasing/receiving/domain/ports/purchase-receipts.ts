import type { ReceivedPieces } from "../../../../stock/channels/purchasing/index.js";

/**
 * Le **reçu** des articles de commande (`plan-stock.md`, § 5.6), écrit une
 * fois par conteneur, avec sa réception au stock.
 */
export abstract class PurchaseReceipts {
  abstract add(shipmentId: string, received: readonly ReceivedPieces[]): Promise<void>;

  /** Les pièces reçues de chaque article d'une commande, toutes réceptions confondues. */
  abstract receivedOf(orderId: string): Promise<ReadonlyMap<string, number>>;
}
