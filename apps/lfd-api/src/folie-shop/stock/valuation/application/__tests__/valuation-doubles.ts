import {
  CostDocumentsReader,
  type CostDocument,
  type CostDocumentIds,
} from "../../../channels/purchasing/index.js";
import type { StockPostingSource } from "../../../ledger/domain/stock-posting-line.js";
import type { Page } from "../../domain/page.js";
import {
  CostVariancesReader,
  type CostVarianceSum,
  type DatedCostVariance,
} from "../../domain/ports/cost-variances.reader.js";
import {
  LedgerSumsReader,
  type LedgerBalance,
  type LedgerPeriodSums,
} from "../../domain/ports/ledger-sums.reader.js";
import {
  StockDocumentsReader,
  type StockDocument,
} from "../../domain/ports/stock-documents.reader.js";
import type { ValuationPeriod } from "../../domain/valuation-period.js";

/** Le registre additionné que le test pose ; il note les bornes qu'on lui demande. */
export class SettableLedger extends LedgerSumsReader {
  balances: readonly LedgerBalance[] = [];
  sums: LedgerPeriodSums = { opening: [], movements: [] };
  readonly asked: string[] = [];

  balancesBefore(end: Date): Promise<readonly LedgerBalance[]> {
    this.asked.push(end.toISOString());
    return Promise.resolve(this.balances);
  }

  sumsOver({ from, to }: ValuationPeriod): Promise<LedgerPeriodSums> {
    this.asked.push(`${from}..${to}`);
    return Promise.resolve(this.sums);
  }
}

/** Des écarts datés ; les sommes se CALCULENT sur eux. */
export class ListedVariances extends CostVariancesReader {
  readonly rows: DatedCostVariance[] = [];

  sumsOver(): Promise<readonly CostVarianceSum[]> {
    return Promise.resolve(
      this.rows.map(({ sku, source, amountMillicents }) => ({
        ...{ sku, sourceType: source.type, count: 1, amountMillicents },
      })),
    );
  }

  listOver(
    _period: ValuationPeriod,
    { offset, limit }: Page,
  ): Promise<readonly DatedCostVariance[]> {
    return Promise.resolve(this.rows.slice(offset, offset + limit));
  }
}

export class StockDocumentsOf extends StockDocumentsReader {
  constructor(private readonly documents: readonly StockDocument[]) {
    super();
  }

  documentsOf(sources: readonly StockPostingSource[]): Promise<ReadonlyMap<string, StockDocument>> {
    const ids = sources.map(({ id }) => id);
    return Promise.resolve(
      new Map(
        this.documents.filter(({ id }) => ids.includes(id)).map((found) => [found.id, found]),
      ),
    );
  }
}

/** Les documents des achats, par identifiant de coût ; il note ce qu'on lui demande. */
export class CostDocumentsOf extends CostDocumentsReader {
  readonly asked: CostDocumentIds[] = [];

  constructor(private readonly documents: ReadonlyMap<string, CostDocument>) {
    super();
  }

  documentsOf(ids: CostDocumentIds): Promise<ReadonlyMap<string, CostDocument>> {
    this.asked.push(ids);
    return Promise.resolve(this.documents);
  }
}
