import type { StockValue } from "../entities/stock-value.js";

/** La valeur des articles, **sans la verrouiller** : pour un écran, jamais avant une écriture. */
export abstract class StockValueReader {
  /** Chaque article demandé a une entrée ; jamais entré, il ne vaut rien. */
  abstract valuesOf(itemRefs: readonly string[]): Promise<ReadonlyMap<string, StockValue>>;
}
