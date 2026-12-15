import type { CostVariance, StockPostingSource } from "../stock-posting-line.js";

/**
 * Le port d'écriture des **écarts de coût** (`plan-stock.md`, § 4.5, § 9.3) :
 * une table en ajout seul, à part du registre, parce qu'un écart n'entre pas
 * dans la valeur du stock. À appeler dans l'unité de travail du geste.
 */
export abstract class CostVariances {
  abstract add(
    source: StockPostingSource,
    variances: readonly CostVariance[],
    occurredAt: Date,
  ): Promise<void>;
}
