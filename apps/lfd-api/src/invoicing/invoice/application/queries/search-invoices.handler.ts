import type { InvoiceSearchHit } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CREDIT_NOTE } from "../../domain/entities/invoice.types.js";
import { InvoiceFinder } from "../../domain/ports/invoice-finder.js";
import { SearchInvoicesQuery } from "./search-invoices.query.js";

/** L'en-tête propose, il ne liste pas. */
const INVOICE_SEARCH_LIMIT = 5;

/** Les propositions « facture » de la recherche de l'en-tête. */
@QueryHandler(SearchInvoicesQuery)
export class SearchInvoicesHandler implements IQueryHandler<
  SearchInvoicesQuery,
  readonly InvoiceSearchHit[]
> {
  constructor(private readonly invoices: InvoiceFinder) {}

  async execute(query: SearchInvoicesQuery): Promise<readonly InvoiceSearchHit[]> {
    const found = await this.invoices.search(query.criterion, INVOICE_SEARCH_LIMIT);
    return found.map((invoice) => ({
      id: invoice.id,
      number: invoice.number,
      kind: invoice.type === CREDIT_NOTE ? "credit_note" : "invoice",
      buyerName: invoice.buyerName,
      issuedOn: invoice.issuedOn.toISOString().slice(0, 10),
      totalTtcCents: invoice.totalTtcCents,
    }));
  }
}
