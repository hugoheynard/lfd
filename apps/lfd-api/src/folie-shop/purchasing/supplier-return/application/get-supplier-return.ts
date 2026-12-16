import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type WithLabelled,
} from "../../../catalogue/channels/index.js";
import { SupplierReturnNotFoundError } from "../domain/errors/supplier-return-errors.js";
import {
  SupplierReturnReader,
  type SupplierReturnView,
} from "../domain/ports/supplier-return.reader.js";

/** Un retour, chaque article nommé. */
export type NamedSupplierReturnView = WithLabelled<SupplierReturnView, "lines">;

/** Un retour et ses lignes, sans aucun montant ; 404 s'il n'existe pas. */
export class GetSupplierReturnQuery {
  constructor(readonly returnId: string) {}
}

@QueryHandler(GetSupplierReturnQuery)
export class GetSupplierReturnHandler implements IQueryHandler<
  GetSupplierReturnQuery,
  NamedSupplierReturnView
> {
  constructor(
    private readonly reader: SupplierReturnReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ returnId }: GetSupplierReturnQuery): Promise<NamedSupplierReturnView> {
    const view = await this.reader.one(returnId);
    if (view === null) {
      throw new SupplierReturnNotFoundError(returnId);
    }
    const label = await articleLabeller(this.catalogue, view.lines);
    return { ...view, lines: view.lines.map(label) };
  }
}
