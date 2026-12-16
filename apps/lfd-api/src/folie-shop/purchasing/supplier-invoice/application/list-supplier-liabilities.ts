import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  SupplierLiabilityReader,
  type SupplierLiability,
} from "../../channels/supplier-liability.reader.js";

/** Ce qui est facturé et validé, par fournisseur et par devise (`plan-stock.md`, § 4.7). */
export class ListSupplierLiabilitiesQuery {}

@QueryHandler(ListSupplierLiabilitiesQuery)
export class ListSupplierLiabilitiesHandler implements IQueryHandler<
  ListSupplierLiabilitiesQuery,
  readonly SupplierLiability[]
> {
  constructor(private readonly reader: SupplierLiabilityReader) {}

  execute(): Promise<readonly SupplierLiability[]> {
    return this.reader.validated();
  }
}
