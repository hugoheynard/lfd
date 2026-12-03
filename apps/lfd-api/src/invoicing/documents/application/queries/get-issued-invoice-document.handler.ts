import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { CustomerDocumentStore } from "../../../../platform/storage/customer-document-store.js";
import { InvoiceNotFoundError } from "../../../invoice/domain/errors/invoice-not-found.error.js";
import { InvoiceReader } from "../../../invoice/domain/ports/invoice.reader.js";
import { type InvoiceDocument, readInvoiceDocument } from "../invoice-document-support.js";
import { GetIssuedInvoiceDocumentQuery } from "./get-issued-invoice-document.query.js";

/**
 * Le PDF/A-3 rangé d'une pièce, dans la comptabilité du back-office :
 * 404 si la pièce n'existe pas, 404 NOMMÉ tant que son rendu n'est pas fait.
 * Une lecture : elle ne rend rien, elle relit ce que le rendu a rangé.
 */
@QueryHandler(GetIssuedInvoiceDocumentQuery)
export class GetIssuedInvoiceDocumentHandler implements IQueryHandler<
  GetIssuedInvoiceDocumentQuery,
  InvoiceDocument
> {
  constructor(
    private readonly invoices: InvoiceReader,
    private readonly store: CustomerDocumentStore,
  ) {}

  async execute(query: GetIssuedInvoiceDocumentQuery): Promise<InvoiceDocument> {
    const invoice = await this.invoices.byId(query.invoiceId);
    if (invoice === null) {
      throw new InvoiceNotFoundError(query.invoiceId);
    }
    return readInvoiceDocument(this.store, invoice);
  }
}
