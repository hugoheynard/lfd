import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  ProductDirectoryReader,
  type DirectoryPage,
  type DirectoryProduct,
  type DirectorySearch,
} from "../../../catalogue/channels/index.js";

export class SearchProductsQuery {
  constructor(readonly search: DirectorySearch) {}
}

/**
 * Les produits qu'un plan de ventes ou un budget désigne. Les achats les
 * servent eux-mêmes, sous leur droit : qui planifie n'a pas forcément celui du
 * catalogue.
 */
@QueryHandler(SearchProductsQuery)
export class SearchProductsHandler implements IQueryHandler<
  SearchProductsQuery,
  DirectoryPage<DirectoryProduct>
> {
  constructor(private readonly products: ProductDirectoryReader) {}

  execute({ search }: SearchProductsQuery): Promise<DirectoryPage<DirectoryProduct>> {
    return this.products.find(search);
  }
}
