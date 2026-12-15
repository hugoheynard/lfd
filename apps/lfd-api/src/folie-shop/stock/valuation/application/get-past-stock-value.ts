import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import type { StockAmount } from "../../channels/stock-valuation.reader.js";
import { pageOf, type Page, type Paged } from "../domain/page.js";
import { LedgerSumsReader, type LedgerBalance } from "../domain/ports/ledger-sums.reader.js";
import { total } from "../domain/services/stock-flow.js";
import { endOfPastDay } from "../domain/valuation-period.js";

export interface PastStockValueView extends Paged<Labelled<LedgerBalance>> {
  readonly day: string;
  readonly total: StockAmount;
}

export class GetPastStockValueQuery {
  /** @param day un jour de Paris fini. */
  constructor(
    readonly day: string,
    readonly page: Page,
  ) {}
}

/**
 * Ce que valait le stock à la fin d'un jour passé, par SKU (`plan-stock.md`,
 * § 9.3) : la somme du registre jusqu'à minuit, exacte puisque chaque
 * variation de valeur y est un mouvement.
 */
@QueryHandler(GetPastStockValueQuery)
export class GetPastStockValueHandler implements IQueryHandler<
  GetPastStockValueQuery,
  PastStockValueView
> {
  constructor(
    private readonly ledger: LedgerSumsReader,
    private readonly catalogue: VariantClassificationReader,
    private readonly clock: Clock,
  ) {}

  async execute({ day, page }: GetPastStockValueQuery): Promise<PastStockValueView> {
    const end = endOfPastDay(day, instantToLocal(this.clock.now()).day);
    const balances = await this.ledger.balancesBefore(end);
    const { count, items } = pageOf(balances, page);
    const label = await articleLabeller(this.catalogue, items);
    return { day, total: total(balances), count, items: items.map(label) };
  }
}
