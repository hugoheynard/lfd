import type { StockItem } from "../entities/stock-item.js";

/** Le port des articles du stock : leur unité, lue et posée à la première entrée. */
export abstract class StockItems {
  /** Les articles connus parmi `itemRefs` ; un article absent n'est jamais entré. */
  abstract loadMany(itemRefs: readonly string[]): Promise<ReadonlyMap<string, StockItem>>;

  /** Enregistre des articles neufs ; un article ne se réécrit jamais. */
  abstract add(items: readonly StockItem[]): Promise<void>;
}
