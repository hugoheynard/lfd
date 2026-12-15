import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SupplierNotFoundError } from "../domain/errors/supplier-errors.js";
import { SupplierReader, type SupplierView } from "../domain/ports/supplier.reader.js";

/** Un fournisseur ; 404 s'il n'existe pas. */
export class GetSupplierQuery {
  constructor(readonly supplierId: string) {}
}

@QueryHandler(GetSupplierQuery)
export class GetSupplierHandler implements IQueryHandler<GetSupplierQuery, SupplierView> {
  constructor(private readonly reader: SupplierReader) {}

  async execute(query: GetSupplierQuery): Promise<SupplierView> {
    const view = await this.reader.one(query.supplierId);
    if (view === null) {
      throw new SupplierNotFoundError(query.supplierId);
    }
    return view;
  }
}
