import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SupplierReturnNotFoundError } from "../domain/errors/supplier-return-errors.js";
import {
  SupplierReturnReader,
  type SupplierReturnView,
} from "../domain/ports/supplier-return.reader.js";

/** Un retour et ses lignes, sans aucun montant ; 404 s'il n'existe pas. */
export class GetSupplierReturnQuery {
  constructor(readonly returnId: string) {}
}

@QueryHandler(GetSupplierReturnQuery)
export class GetSupplierReturnHandler implements IQueryHandler<
  GetSupplierReturnQuery,
  SupplierReturnView
> {
  constructor(private readonly reader: SupplierReturnReader) {}

  async execute({ returnId }: GetSupplierReturnQuery): Promise<SupplierReturnView> {
    const view = await this.reader.one(returnId);
    if (view === null) {
      throw new SupplierReturnNotFoundError(returnId);
    }
    return view;
  }
}
