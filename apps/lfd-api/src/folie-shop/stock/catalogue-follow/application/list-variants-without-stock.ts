import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ActiveVariantsReader, type ActiveVariant } from "../../../catalogue/channels/index.js";
import { StockTotalsReader } from "../domain/stock-totals.reader.js";

export class ListVariantsWithoutStockQuery {}

/**
 * **Les déclinaisons sans stock** (`plan-stock.md`, § 12) : actives, d'un
 * produit en service, et sans une pièce nulle part — pas même en route.
 */
@QueryHandler(ListVariantsWithoutStockQuery)
export class ListVariantsWithoutStockHandler implements IQueryHandler<
  ListVariantsWithoutStockQuery,
  readonly ActiveVariant[]
> {
  constructor(
    private readonly stock: StockTotalsReader,
    private readonly variants: ActiveVariantsReader,
  ) {}

  async execute(): Promise<readonly ActiveVariant[]> {
    const [totals, variants] = await Promise.all([this.stock.totals(), this.variants.all()]);
    return variants.filter((variant) => !totals.has(variant.sku));
  }
}
