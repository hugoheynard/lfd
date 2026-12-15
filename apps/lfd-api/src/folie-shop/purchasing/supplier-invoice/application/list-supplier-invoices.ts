import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { SupplierInvoiceStatus } from "../domain/entities/supplier-invoice.js";
import {
  SupplierInvoiceReader,
  type SupplierInvoiceSummary,
} from "../domain/ports/supplier-invoice.reader.js";

/** Les factures d'un état, la plus récente d'abord. */
export class ListSupplierInvoicesQuery {
  constructor(readonly status: SupplierInvoiceStatus) {}
}

@QueryHandler(ListSupplierInvoicesQuery)
export class ListSupplierInvoicesHandler implements IQueryHandler<
  ListSupplierInvoicesQuery,
  readonly SupplierInvoiceSummary[]
> {
  constructor(private readonly reader: SupplierInvoiceReader) {}

  execute(query: ListSupplierInvoicesQuery): Promise<readonly SupplierInvoiceSummary[]> {
    return this.reader.list(query.status);
  }
}
