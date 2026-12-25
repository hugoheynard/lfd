import type { ProductSearchView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { ProductFinder } from "../../domain/ports/product-finder.js";
import { productSearchWords } from "../../domain/product-sales/product-search-words.js";
import { SearchProductsQuery } from "./search-products.query.js";

/** L'en-tête propose, il ne liste pas. */
const HITS_LIMIT = 5;

@QueryHandler(SearchProductsQuery)
export class SearchProductsHandler implements IQueryHandler<
  SearchProductsQuery,
  ProductSearchView
> {
  constructor(private readonly finder: ProductFinder) {}

  async execute({ text }: SearchProductsQuery): Promise<ProductSearchView> {
    return { products: await this.finder.search(productSearchWords(text), HITS_LIMIT) };
  }
}
