import type { RetailSale } from "../entities/retail-sale.js";

/**
 * Les ventes enregistrées. À appeler sous le verrou de la commande : une vente
 * ne s'écrit qu'une fois, et la base refuse la seconde de toute façon.
 */
export abstract class RetailSaleRepository {
  /** La vente de la commande et ses mouvements ; `null` si elle n'en a pas. */
  abstract load(orderId: string): Promise<RetailSale | null>;
  /** Écrit la vente si elle est neuve, et ses mouvements neufs. */
  abstract save(sale: RetailSale): Promise<void>;
}
