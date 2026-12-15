import type { StockAmount } from "../../../channels/stock-valuation.reader.js";
import type { StockPostingSource } from "../../../ledger/domain/stock-posting-line.js";
import type { Page } from "../page.js";
import type { ValuationPeriod } from "../valuation-period.js";

/** Des pièces perdues, signées comme au registre. */
export interface DatedLoss extends StockAmount {
  readonly id: string;
  readonly occurredAt: Date;
  readonly sku: string;
  readonly locationId: string;
  readonly locationName: string;
  /** Une perte, ou ce qu'un inventaire n'a pas retrouvé. */
  readonly reason: "write_off" | "count_adjust";
  readonly source: StockPostingSource;
}

/** Les pertes d'une période, une par une (`plan-stock.md`, § 9.3). */
export abstract class LossesReader {
  abstract totalOver(period: ValuationPeriod): Promise<StockAmount & { readonly count: number }>;

  /** De la plus ancienne à la plus récente. */
  abstract listOver(period: ValuationPeriod, page: Page): Promise<readonly DatedLoss[]>;
}
