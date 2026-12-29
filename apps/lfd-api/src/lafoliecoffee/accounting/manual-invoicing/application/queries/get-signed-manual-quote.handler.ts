import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CustomerDocumentStore } from "../../../../../platform/storage/customer-document-store.js";
import {
  ManualQuoteNotFoundError,
  ManualQuoteNotSignedError,
} from "../../domain/errors/manual-quote-errors.js";
import { ManualQuotesReader } from "../../domain/ports/manual-quote.repository.js";
import { GetSignedManualQuoteQuery } from "./get-signed-manual-quote.query.js";

export interface SignedManualQuoteFile {
  readonly fileName: string;
  readonly contentType: string;
  readonly bytes: Buffer;
}

/**
 * **L'exemplaire signé, relu** : une preuve qu'on ne sait pas produire ne prouve
 * rien.
 *
 * @throws {ManualQuoteNotFoundError} @throws {ManualQuoteNotSignedError}
 */
@QueryHandler(GetSignedManualQuoteQuery)
export class GetSignedManualQuoteHandler implements IQueryHandler<
  GetSignedManualQuoteQuery,
  SignedManualQuoteFile
> {
  constructor(
    private readonly quotes: ManualQuotesReader,
    private readonly store: CustomerDocumentStore,
  ) {}

  async execute({ quoteId }: GetSignedManualQuoteQuery): Promise<SignedManualQuoteFile> {
    const quote = await this.quotes.byId(quoteId);
    if (quote === null) {
      throw new ManualQuoteNotFoundError(quoteId);
    }
    if (quote.signed === null) {
      throw new ManualQuoteNotSignedError(quote.number);
    }
    const { key, fileName, contentType } = quote.signed;
    return { fileName, contentType, bytes: await this.store.read(key) };
  }
}
