import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { InvoiceDocument } from "../../../../../invoicing/channels/documents/index.js";
import { ManualQuoteNotFoundError } from "../../domain/errors/manual-quote-errors.js";
import { ManualQuotesReader } from "../../domain/ports/manual-quote.repository.js";
import { ManualQuoteDocuments } from "../manual-quote-documents.js";
import { GetManualQuoteDocumentQuery } from "./get-manual-quote-document.query.js";

/**
 * **Le PDF d'un devis libre** (`plan-facture-libre.md`, § 2.6) : celui qui est
 * parti s'il est rangé, sinon un rendu en mémoire — une lecture n'écrit rien.
 * Un brouillon porte « BROUILLON » en filigrane.
 *
 * @throws {ManualQuoteNotFoundError}
 */
@QueryHandler(GetManualQuoteDocumentQuery)
export class GetManualQuoteDocumentHandler implements IQueryHandler<
  GetManualQuoteDocumentQuery,
  InvoiceDocument
> {
  constructor(
    private readonly quotes: ManualQuotesReader,
    private readonly documents: ManualQuoteDocuments,
  ) {}

  async execute({ quoteId }: GetManualQuoteDocumentQuery): Promise<InvoiceDocument> {
    const quote = await this.quotes.byId(quoteId);
    if (quote === null) {
      throw new ManualQuoteNotFoundError(quoteId);
    }
    return this.documents.bytesOf(quote);
  }
}
