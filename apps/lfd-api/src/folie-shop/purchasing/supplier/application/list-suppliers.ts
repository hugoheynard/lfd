import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { PurchasingStatus } from "../domain/entities/supplier.js";
import { SupplierReader, type SupplierView } from "../domain/ports/supplier.reader.js";

/** Les fournisseurs en service, ou archivés, par nom. */
export class ListSuppliersQuery {
  constructor(readonly status: PurchasingStatus) {}
}

@QueryHandler(ListSuppliersQuery)
export class ListSuppliersHandler implements IQueryHandler<
  ListSuppliersQuery,
  readonly SupplierView[]
> {
  constructor(private readonly reader: SupplierReader) {}

  execute(query: ListSuppliersQuery): Promise<readonly SupplierView[]> {
    return this.reader.list(query.status);
  }
}
