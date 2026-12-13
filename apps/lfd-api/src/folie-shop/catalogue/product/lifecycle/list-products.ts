import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  ProductReader,
  type ProductListFilter,
  type ProductSummaryView,
} from "../domain/ports/product.reader.js";

/** Les produits d'un onglet (brouillons par défaut, ou archivés), d'une catégorie si on la choisit. */
export class ListProductsQuery {
  constructor(readonly filter: ProductListFilter) {}
}

@QueryHandler(ListProductsQuery)
export class ListProductsHandler implements IQueryHandler<
  ListProductsQuery,
  readonly ProductSummaryView[]
> {
  constructor(private readonly reader: ProductReader) {}

  execute(query: ListProductsQuery): Promise<readonly ProductSummaryView[]> {
    return this.reader.list(query.filter);
  }
}
