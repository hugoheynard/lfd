import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { PurchasingStatus } from "../../supplier/domain/entities/supplier.js";
import { SupplierPackReader, type SupplierPackView } from "../domain/ports/supplier-pack.reader.js";

/** Les cartons d'un fournisseur, en service ou archivés, par référence. */
export class ListSupplierPacksQuery {
  constructor(
    readonly supplierId: string,
    readonly status: PurchasingStatus,
  ) {}
}

@QueryHandler(ListSupplierPacksQuery)
export class ListSupplierPacksHandler implements IQueryHandler<
  ListSupplierPacksQuery,
  readonly SupplierPackView[]
> {
  constructor(private readonly reader: SupplierPackReader) {}

  execute(query: ListSupplierPacksQuery): Promise<readonly SupplierPackView[]> {
    return this.reader.list(query.supplierId, query.status);
  }
}
