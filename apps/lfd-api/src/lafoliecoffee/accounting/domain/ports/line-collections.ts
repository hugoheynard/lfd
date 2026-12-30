import type { InvoiceCollection } from "../entities/invoice-collection.js";
import type { OrderCollection } from "../entities/order-collection.js";

/** Ce qu'une ligne de lot encaisse : une commande, ou une facture libre. */
export type LineCollection = OrderCollection | InvoiceCollection;

/**
 * **Tout ce que portent les lignes d'un lot**, commandes et factures libres
 * ensemble. Les gestes du lot, de la banque et des retours passent par ici :
 * un geste qui ne verrait que les commandes laisserait une facture libre
 * prélevée au lieu de la rendre, ou l'inverse.
 *
 * Les factures libres sont VERROUILLÉES en les lisant : à appeler sous
 * `UnitOfWork.run`.
 */
export abstract class LineCollections {
  abstract ofBatch(batchId: string): Promise<readonly LineCollection[]>;

  /** Ce que porte UNE ligne : un retour bancaire la touche entière. */
  abstract ofLine(batchId: string, rank: number): Promise<readonly LineCollection[]>;

  abstract saveAll(collections: readonly LineCollection[]): Promise<void>;
}
