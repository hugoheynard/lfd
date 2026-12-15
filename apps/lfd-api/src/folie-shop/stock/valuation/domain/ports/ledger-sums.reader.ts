import type { StockMovementReason } from "../../../ledger/domain/movement-reasons.js";
import type { ValuationPeriod } from "../valuation-period.js";

/** Ce qu'un article tenait à un instant, somme du registre jusque-là. */
export interface LedgerBalance {
  readonly sku: string;
  readonly pieces: number;
  readonly valueMillicents: bigint;
}

/** Ce qu'une raison a fait bouger d'un article ; `entering` sépare un inventaire en plus d'un inventaire en moins. */
export interface LedgerSum extends LedgerBalance {
  readonly reason: StockMovementReason;
  readonly entering: boolean;
}

export interface LedgerPeriodSums {
  /** Tout ce qui précède la période. */
  readonly opening: readonly LedgerBalance[];
  readonly movements: readonly LedgerSum[];
}

/**
 * Le registre additionné (`plan-stock.md`, § 9.3) : il ne se réécrit jamais,
 * donc une somme jusqu'à une date passée est exacte. Au plus quelques lignes
 * par article.
 */
export abstract class LedgerSumsReader {
  /** Les articles qui tenaient une pièce ou une valeur avant `end` (exclu), par SKU. */
  abstract balancesBefore(end: Date): Promise<readonly LedgerBalance[]>;

  /** L'ouverture et les mouvements de la période, du même instantané. */
  abstract sumsOver(period: ValuationPeriod): Promise<LedgerPeriodSums>;
}
