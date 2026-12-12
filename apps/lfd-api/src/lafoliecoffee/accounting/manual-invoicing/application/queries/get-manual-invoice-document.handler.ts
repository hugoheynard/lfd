import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import {
  type InvoiceDocument,
  readInvoiceDocument,
} from "../../../../../invoicing/channels/documents/index.js";
import { InvoiceById, invoiceOfRecord } from "../../../../../invoicing/channels/readings/index.js";
import { CustomerDocumentStore } from "../../../../../platform/storage/customer-document-store.js";
import { ManualInvoiceNotFoundError } from "../../domain/errors/manual-invoice-issuance-errors.js";
import { ManualInvoiceActivitiesReader } from "../../domain/ports/manual-invoice-activities.js";
import { GetManualInvoiceDocumentQuery } from "./get-manual-invoice-document.query.js";

/**
 * **Le PDF d'une pièce libre**, sous le droit `manual_invoices`
 * (`plan-facture-libre.md`, § 2.12 nonies) : une facture libre ou un de ses
 * avoirs — toute pièce inscrite à `manual_invoice`, qui porte aussi les
 * avoirs. Une pièce de bons répond le 404 d'une pièce inconnue : ce droit
 * n'ouvre pas les factures du mois. Tant que le rendu n'est pas fait, le 404
 * nommé du bloc. Une lecture : elle relit ce que le rendu a rangé.
 *
 * @throws {ManualInvoiceNotFoundError}
 * @throws {InvoiceDocumentNotRenderedError}
 */
@QueryHandler(GetManualInvoiceDocumentQuery)
export class GetManualInvoiceDocumentHandler implements IQueryHandler<
  GetManualInvoiceDocumentQuery,
  InvoiceDocument
> {
  constructor(
    private readonly activities: ManualInvoiceActivitiesReader,
    private readonly invoices: InvoiceById,
    private readonly store: CustomerDocumentStore,
  ) {}

  async execute({ invoiceId }: GetManualInvoiceDocumentQuery): Promise<InvoiceDocument> {
    const activity = (await this.activities.activitiesOf([invoiceId])).get(invoiceId);
    const invoice =
      activity === undefined ? null : await invoiceOfRecord(await this.invoices.byId(invoiceId));
    if (invoice === null) {
      throw new ManualInvoiceNotFoundError(invoiceId);
    }
    return readInvoiceDocument(this.store, invoice);
  }
}
