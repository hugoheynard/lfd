import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { EventQuotes, type EventQuote } from "../../../../events/channels/commerce/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ManualQuote } from "../domain/entities/manual-quote.js";
import { ManualQuotesReader } from "../domain/ports/manual-quote.repository.js";

/** **Le devis libre, pour les événements** — le port qu'ils déclarent. */
@Injectable()
export class ManualQuoteEventQuotes extends EventQuotes {
  constructor(
    private readonly quotes: ManualQuotesReader,
    private readonly clock: Clock,
  ) {
    super();
  }

  async find(quoteId: string): Promise<EventQuote | null> {
    const quote = await this.quotes.byId(quoteId);
    if (quote === null) {
      return null;
    }
    return {
      id: quote.id,
      number: quote.number,
      state: ManualQuote.restore(quote).stateOn(instantToLocal(this.clock.now()).day),
      companyId: quote.buyer.kind === "company" ? quote.buyer.companyId : null,
    };
  }
}
