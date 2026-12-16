import type { StockOnHand } from "../../../channels/stock-on-hand.reader.js";

/**
 * Tout le stock d'**un emplacement**, pour l'écran : la même règle que
 * `StockOnHandReader`, prise par l'autre bout.
 */
export abstract class LocationStockReader {
  /** Par SKU ; un SKU sans pièce n'a pas d'entrée. Les kits virtuels calculables ici y sont. */
  abstract at(locationId: string): Promise<readonly StockOnHand[]>;
}
