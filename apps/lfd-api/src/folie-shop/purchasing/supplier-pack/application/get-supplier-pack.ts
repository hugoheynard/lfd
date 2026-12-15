import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SupplierPackNotFoundError } from "../domain/errors/supplier-pack-errors.js";
import { SupplierPackReader, type SupplierPackView } from "../domain/ports/supplier-pack.reader.js";

/** Un carton et son contenu ; 404 s'il n'existe pas. */
export class GetSupplierPackQuery {
  constructor(readonly packId: string) {}
}

@QueryHandler(GetSupplierPackQuery)
export class GetSupplierPackHandler implements IQueryHandler<
  GetSupplierPackQuery,
  SupplierPackView
> {
  constructor(private readonly reader: SupplierPackReader) {}

  async execute(query: GetSupplierPackQuery): Promise<SupplierPackView> {
    const view = await this.reader.one(query.packId);
    if (view === null) {
      throw new SupplierPackNotFoundError(query.packId);
    }
    return view;
  }
}
