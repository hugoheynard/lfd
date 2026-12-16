import type { CostVariance, StockPostingSource } from "../stock-posting-line.js";

/**
 * Le port de lecture des **écarts de coût d'un geste** (`plan-stock.md`,
 * § 9.3), distinct de leur écriture (ISP) : une contre-passation reprend ce
 * qui a été écrit, pas un recalcul.
 */
export abstract class SourceVariancesReader {
  abstract of(source: StockPostingSource): Promise<readonly Omit<CostVariance, "id">[]>;
}
