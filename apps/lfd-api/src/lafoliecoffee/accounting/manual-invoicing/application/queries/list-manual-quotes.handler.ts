import type { ManualQuotesView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../../platform/time/clock.js";
import { ManualQuotesReader } from "../../domain/ports/manual-quote.repository.js";
import { ManualQuoteViews } from "../manual-quote-views.js";
import { ListManualQuotesQuery } from "./list-manual-quotes.query.js";

/**
 * **La liste des devis libres** (`plan-facture-libre.md`, § 2.12 decies) :
 * état (« expiré » jugé au jour de Paris), validité, montant, facture liée.
 * Le filtre d'état se juge sur l'état LU : un devis expiré n'est pas « envoyé ».
 */
@QueryHandler(ListManualQuotesQuery)
export class ListManualQuotesHandler implements IQueryHandler<
  ListManualQuotesQuery,
  ManualQuotesView
> {
  constructor(
    private readonly quotes: ManualQuotesReader,
    private readonly views: ManualQuoteViews,
    private readonly clock: Clock,
  ) {}

  async execute({ filters }: ListManualQuotesQuery): Promise<ManualQuotesView> {
    const quotes = await this.quotes.list(
      filters.legalEntityId === undefined ? {} : { legalEntityId: filters.legalEntityId },
    );
    const summaries = await this.views.summaries(quotes, this.clock.now());
    return {
      quotes:
        filters.state === undefined
          ? summaries
          : summaries.filter((quote) => quote.state === filters.state),
    };
  }
}
