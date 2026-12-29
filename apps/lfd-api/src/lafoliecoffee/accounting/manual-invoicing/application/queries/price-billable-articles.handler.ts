import type { BillableArticlePricesView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { withCatalogueSnapshot } from "../../../../catalog/application/catalogue-snapshot-scope.js";
import { BillableArticles } from "../../domain/ports/billable-articles.js";
import { BillableBuyers } from "../billable-buyers.js";
import { PriceBillableArticlesQuery } from "./price-billable-articles.query.js";

/**
 * **Le prix des articles d'une facture libre, pour son acheteur**
 * (`plan-articles-de-la-facture-libre.md`, § 2.3) : une proposition, que la
 * ligne reprend ou remplace. Rien n'est écrit.
 */
@QueryHandler(PriceBillableArticlesQuery)
export class PriceBillableArticlesHandler implements IQueryHandler<
  PriceBillableArticlesQuery,
  BillableArticlePricesView
> {
  constructor(
    private readonly buyers: BillableBuyers,
    private readonly articles: BillableArticles,
  ) {}

  execute({ buyer, lines }: PriceBillableArticlesQuery): Promise<BillableArticlePricesView> {
    return withCatalogueSnapshot(async () => ({
      prices: await this.articles.priced(await this.buyers.resolve(buyer), lines),
    }));
  }
}
