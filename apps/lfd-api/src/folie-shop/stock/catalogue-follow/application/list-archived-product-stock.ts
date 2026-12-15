import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ArchivedVariantsReader, type NamedVariant } from "../../../catalogue/channels/index.js";
import { StockTotalsReader } from "../domain/stock-totals.reader.js";

export class ListArchivedProductStockQuery {}

export interface ArchivedProductStock extends NamedVariant {
  readonly pieces: number;
}

/**
 * **Ce qui reste d'un produit archivé** (`plan-stock.md`, § 12) : le catalogue
 * ne refuse pas l'archivage, le stock non plus ; il le montre. Lu à la
 * demande : rien à tenir d'un fait à l'autre.
 */
@QueryHandler(ListArchivedProductStockQuery)
export class ListArchivedProductStockHandler implements IQueryHandler<
  ListArchivedProductStockQuery,
  readonly ArchivedProductStock[]
> {
  constructor(
    private readonly stock: StockTotalsReader,
    private readonly variants: ArchivedVariantsReader,
  ) {}

  async execute(): Promise<readonly ArchivedProductStock[]> {
    const totals = await this.stock.totals();
    const archived = await this.variants.archivedAmong([...totals.keys()]);
    return [...totals].flatMap(([sku, pieces]) => {
      const variant = archived.get(sku);
      return variant === undefined ? [] : [{ ...variant, pieces }];
    });
  }
}
