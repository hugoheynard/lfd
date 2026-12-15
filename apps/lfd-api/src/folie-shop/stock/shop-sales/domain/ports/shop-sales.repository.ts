import type { ShopSales } from "../entities/shop-sales.js";

/** Le port d'**écriture** des ventes saisies : un lot s'ajoute, il ne se reprend pas. */
export abstract class ShopSalesRepository {
  /**
   * @param shopName pour le refus.
   * @throws {ShopSalesAlreadyRecordedError} la base refuse un second lot du jour
   *         qui ne se dit pas complément.
   */
  abstract add(sales: ShopSales, shopName: string): Promise<void>;
}
