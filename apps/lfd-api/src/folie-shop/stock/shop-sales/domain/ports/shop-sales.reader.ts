import type { ShopSalesSnapshot } from "../entities/shop-sales.js";

/** Un lot de ventes tel que l'écran le lit, sa boutique nommée ; aucune valeur. */
export interface ShopSalesDetail extends Omit<ShopSalesSnapshot, "locationId"> {
  readonly shop: { readonly id: string; readonly name: string };
}

/** Le port de **lecture** des ventes saisies. */
export abstract class ShopSalesReader {
  /**
   * Les jours les plus récents d'abord ; au plus `limit`.
   *
   * @param shopId `null` : toutes les boutiques.
   */
  abstract list(shopId: string | null, limit: number): Promise<readonly ShopSalesDetail[]>;

  abstract one(id: string): Promise<ShopSalesDetail | null>;
}
