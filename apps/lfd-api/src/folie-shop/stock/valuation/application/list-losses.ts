import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import type { StockAmount, StockDayRange } from "../../channels/stock-valuation.reader.js";
import type { Page, Paged } from "../domain/page.js";
import { LossesReader, type DatedLoss } from "../domain/ports/losses.reader.js";
import { ValuationPeriod } from "../domain/valuation-period.js";
import { SourceDocuments, type SourceView } from "./source-documents.js";

export interface LossView extends Omit<DatedLoss, "source"> {
  readonly source: SourceView;
}

/** Le total porte sur toute la période, pas sur la page. */
export interface LossesView extends Paged<Labelled<LossView>>, StockDayRange {
  readonly total: StockAmount;
}

export class ListLossesQuery {
  constructor(
    readonly days: StockDayRange,
    readonly page: Page,
  ) {}
}

/** Les pertes d'une période, valorisées, avec le document qui les a écrites (`plan-stock.md`, § 9.3). */
@QueryHandler(ListLossesQuery)
export class ListLossesHandler implements IQueryHandler<ListLossesQuery, LossesView> {
  constructor(
    private readonly losses: LossesReader,
    private readonly sources: SourceDocuments,
    private readonly catalogue: VariantClassificationReader,
    private readonly clock: Clock,
  ) {}

  async execute({ days, page }: ListLossesQuery): Promise<LossesView> {
    const period = ValuationPeriod.of(days, instantToLocal(this.clock.now()).day);
    const [{ count, pieces, valueMillicents }, listed] = await Promise.all([
      this.losses.totalOver(period),
      this.losses.listOver(period, page),
    ]);
    const [label, view] = await Promise.all([
      articleLabeller(this.catalogue, listed),
      this.sources.viewer(listed.map(({ source }) => source)),
    ]);
    return {
      from: period.from,
      to: period.to,
      total: { pieces, valueMillicents },
      count,
      items: listed.map((loss) => label({ ...loss, source: view(loss.source) })),
    };
  }
}
