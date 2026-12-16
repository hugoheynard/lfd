import type { StockOnHand } from "../../../channels/stock-on-hand.reader.js";

/**
 * **Les pièces tenues**, au solde : sans les kits virtuels, qui n'en ont pas.
 * Les lectures publiées s'appuient dessus et y ajoutent ce qui se calcule.
 */
export abstract class HeldStockReader {
  /** Un SKU sans pièce n'a pas d'entrée ; les emplacements par nom. Une requête, quel que soit le lot. */
  abstract of(skus: readonly string[]): Promise<ReadonlyMap<string, readonly StockOnHand[]>>;

  /** Par SKU ; un SKU sans pièce n'a pas d'entrée. */
  abstract at(locationId: string): Promise<readonly StockOnHand[]>;
}
