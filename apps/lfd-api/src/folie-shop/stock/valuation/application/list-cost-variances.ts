import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import {
  articleLabeller,
  VariantClassificationReader,
  type ArticleLabel,
} from "../../../catalogue/channels/index.js";
import type { StockDayRange } from "../../channels/stock-valuation.reader.js";
import type { Page, Paged } from "../domain/page.js";
import {
  CostVariancesReader,
  type DatedCostVariance,
} from "../domain/ports/cost-variances.reader.js";
import { ValuationPeriod } from "../domain/valuation-period.js";
import { SourceDocuments, type SourceView } from "./source-documents.js";

export interface CostVarianceView extends Omit<DatedCostVariance, "source"> {
  readonly source: SourceView;
  /** `null` : pas d'article, ou un SKU que le catalogue ne connaît pas. */
  readonly article: ArticleLabel | null;
}

/** Le total porte sur toute la période, pas sur la page. */
export interface CostVariancesView extends Paged<CostVarianceView>, StockDayRange {
  readonly totalMillicents: bigint;
}

export class ListCostVariancesQuery {
  constructor(
    readonly days: StockDayRange,
    readonly page: Page,
  ) {}
}

/** Les coûts que le stock n'a pas pris, un par un, avec leur document (`plan-stock.md`, § 9.3). */
@QueryHandler(ListCostVariancesQuery)
export class ListCostVariancesHandler implements IQueryHandler<
  ListCostVariancesQuery,
  CostVariancesView
> {
  constructor(
    private readonly variances: CostVariancesReader,
    private readonly sources: SourceDocuments,
    private readonly catalogue: VariantClassificationReader,
    private readonly clock: Clock,
  ) {}

  async execute({ days, page }: ListCostVariancesQuery): Promise<CostVariancesView> {
    const period = ValuationPeriod.of(days, instantToLocal(this.clock.now()).day);
    const [sums, listed] = await Promise.all([
      this.variances.sumsOver(period),
      this.variances.listOver(period, page),
    ]);
    const known = listed.flatMap(({ sku }) => (sku === null ? [] : [{ sku }]));
    const [label, view] = await Promise.all([
      articleLabeller(this.catalogue, known),
      this.sources.viewer(listed.map(({ source }) => source)),
    ]);
    return {
      from: period.from,
      to: period.to,
      totalMillicents: sums.reduce((sum, { amountMillicents }) => sum + amountMillicents, 0n),
      count: sums.reduce((sum, { count }) => sum + count, 0),
      items: listed.map((variance) => ({
        ...variance,
        source: view(variance.source),
        article: variance.sku === null ? null : label({ sku: variance.sku }).article,
      })),
    };
  }
}
