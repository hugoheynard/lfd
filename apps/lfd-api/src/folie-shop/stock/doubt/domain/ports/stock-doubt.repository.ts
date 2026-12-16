import type { StockDoubt } from "../entities/stock-doubt.js";

/** Le port d'**écriture** des doutes. */
export abstract class StockDoubtRepository {
  /** Les doutes ouverts d'un entrepôt, par SKU. @param skus absent : tous. */
  abstract openAt(locationId: string, skus?: readonly string[]): Promise<readonly StockDoubt[]>;

  abstract save(doubt: StockDoubt): Promise<void>;
}
