import type { RetailSale } from "../entities/retail-sale.js";

/**
 * La vente, telle que le client qui a passé la commande peut la lire. À part
 * de `RetailSaleRepository`, qui n'a pas de mur : une route client ne doit pas
 * pouvoir l'oublier.
 */
export abstract class ClientRetailSaleReader {
  /**
   * @returns `null` si la vente n'existe pas, ou si la commande n'est pas celle
   *   d'un particulier passée par ce client — sans dire lequel des deux.
   */
  abstract saleOf(orderId: string, userId: string): Promise<RetailSale | null>;
}
