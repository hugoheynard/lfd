import type { ManualQuoteDetailView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../../platform/time/clock.js";
import { ManualQuoteNotFoundError } from "../../domain/errors/manual-quote-errors.js";
import { ManualQuotesReader } from "../../domain/ports/manual-quote.repository.js";
import { ManualQuoteViews } from "../manual-quote-views.js";
import { GetManualQuoteQuery } from "./get-manual-quote.query.js";

/** **Le détail d'un devis libre** (`plan-facture-libre.md`, § 2.12 decies). @throws {ManualQuoteNotFoundError} */
@QueryHandler(GetManualQuoteQuery)
export class GetManualQuoteHandler implements IQueryHandler<
  GetManualQuoteQuery,
  ManualQuoteDetailView
> {
  constructor(
    private readonly quotes: ManualQuotesReader,
    private readonly views: ManualQuoteViews,
    private readonly clock: Clock,
  ) {}

  async execute({ quoteId }: GetManualQuoteQuery): Promise<ManualQuoteDetailView> {
    const quote = await this.quotes.byId(quoteId);
    if (quote === null) {
      throw new ManualQuoteNotFoundError(quoteId);
    }
    return this.views.detail(quote, this.clock.now());
  }
}
