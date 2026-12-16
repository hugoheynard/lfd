import type { StockPostingSource } from "../../../ledger/domain/stock-posting-line.js";
import type { Page } from "../page.js";
import type { ValuationPeriod } from "../valuation-period.js";

/** Un écart de coût de la période ; son signe est celui de `CostVariance`. */
export interface DatedCostVariance {
  readonly id: string;
  readonly occurredAt: Date;
  /** `null` : aucun article ne pouvait porter ce coût. */
  readonly sku: string | null;
  readonly amountMillicents: bigint;
  readonly source: StockPostingSource;
}

/** Les écarts d'un article pour une source, additionnés. */
export interface CostVarianceSum {
  readonly sku: string | null;
  readonly sourceType: string;
  readonly count: number;
  readonly amountMillicents: bigint;
}

/**
 * Les écarts de coût d'une période (`plan-stock.md`, § 4.5, § 5.6, § 9.3) :
 * la table des écarts, et les frais qu'une réception validée n'a pu poser
 * sur aucun article. Ceux-là se lisent sur la réception, sans être recopiés.
 */
export abstract class CostVariancesReader {
  abstract sumsOver(period: ValuationPeriod): Promise<readonly CostVarianceSum[]>;

  /** Du plus ancien au plus récent. */
  abstract listOver(period: ValuationPeriod, page: Page): Promise<readonly DatedCostVariance[]>;
}
