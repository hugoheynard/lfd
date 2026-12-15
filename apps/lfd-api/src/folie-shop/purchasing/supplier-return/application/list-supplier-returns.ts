import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { SupplierReturnStatus } from "../domain/entities/supplier-return-state.js";
import {
  SupplierReturnReader,
  type SupplierReturnSummary,
} from "../domain/ports/supplier-return.reader.js";

/** Les retours d'un état, le plus récent d'abord. */
export class ListSupplierReturnsQuery {
  constructor(readonly status: SupplierReturnStatus) {}
}

@QueryHandler(ListSupplierReturnsQuery)
export class ListSupplierReturnsHandler implements IQueryHandler<
  ListSupplierReturnsQuery,
  readonly SupplierReturnSummary[]
> {
  constructor(private readonly reader: SupplierReturnReader) {}

  execute(query: ListSupplierReturnsQuery): Promise<readonly SupplierReturnSummary[]> {
    return this.reader.list(query.status);
  }
}
