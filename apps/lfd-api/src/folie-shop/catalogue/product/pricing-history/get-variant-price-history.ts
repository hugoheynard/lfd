import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { VariantNotFoundError } from "../domain/errors/variant-errors.js";
import {
  VariantPriceHistoryReader,
  type PriceChangeView,
} from "../domain/ports/variant-price-history.reader.js";

export class GetVariantPriceHistoryQuery {
  constructor(
    readonly productId: string,
    readonly variantId: string,
  ) {}
}

/**
 * L'historique des prix d'une déclinaison, du plus récent au plus ancien
 * (§ 5.10) ; 404 si la déclinaison n'est pas sur ce produit ou a été supprimée.
 */
@QueryHandler(GetVariantPriceHistoryQuery)
export class GetVariantPriceHistoryHandler implements IQueryHandler<
  GetVariantPriceHistoryQuery,
  readonly PriceChangeView[]
> {
  constructor(private readonly reader: VariantPriceHistoryReader) {}

  async execute(query: GetVariantPriceHistoryQuery): Promise<readonly PriceChangeView[]> {
    const history = await this.reader.historyOf(query.productId, query.variantId);
    if (history === null) {
      throw new VariantNotFoundError(query.variantId);
    }
    return history;
  }
}
