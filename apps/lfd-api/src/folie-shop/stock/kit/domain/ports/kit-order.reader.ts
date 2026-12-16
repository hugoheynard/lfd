import type { KitOrderSnapshot } from "../entities/kit-order.js";

/** Un assemblage tel que l'écran le lit, son entrepôt nommé ; aucune valeur. */
export interface KitOrderDetail extends Omit<KitOrderSnapshot, "locationId"> {
  readonly location: { readonly id: string; readonly name: string };
}

/** Le port de **lecture** des assemblages. */
export abstract class KitOrderReader {
  /** Les derniers d'abord ; au plus `limit`. */
  abstract list(limit: number): Promise<readonly KitOrderDetail[]>;

  abstract one(id: string): Promise<KitOrderDetail | null>;
}
