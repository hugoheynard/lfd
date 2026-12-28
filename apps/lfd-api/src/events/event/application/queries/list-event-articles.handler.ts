import type { EventArticleView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { EventArticles } from "../../../channels/commerce/index.js";
import { ListEventArticlesQuery } from "./list-event-articles.query.js";

/** Sert les produits du catalogue à qui prépare un événement, sans le droit du catalogue. */
@QueryHandler(ListEventArticlesQuery)
export class ListEventArticlesHandler implements IQueryHandler<
  ListEventArticlesQuery,
  readonly EventArticleView[]
> {
  constructor(private readonly articles: EventArticles) {}

  async execute(): Promise<readonly EventArticleView[]> {
    const articles = await this.articles.list();
    return articles.map(({ sku, name, saleUnit }) => ({ sku, name, saleUnit }));
  }
}
