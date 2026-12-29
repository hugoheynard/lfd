import type { BillableArticlesView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { withCatalogueSnapshot } from "../../../../catalog/application/catalogue-snapshot-scope.js";
import { BillableArticles } from "../../domain/ports/billable-articles.js";
import { BillableBuyers } from "../billable-buyers.js";
import { SearchBillableArticlesQuery } from "./search-billable-articles.query.js";

/** Au-delà, l'équipe précise sa recherche. */
export const BILLABLE_ARTICLES_LIMIT = 20;

/**
 * **Chercher un article de catalogue pour une ligne libre**
 * (`plan-articles-de-la-facture-libre.md`, § 2.4). Lu dans l'instantané du
 * catalogue : la recherche part à la frappe.
 */
@QueryHandler(SearchBillableArticlesQuery)
export class SearchBillableArticlesHandler implements IQueryHandler<
  SearchBillableArticlesQuery,
  BillableArticlesView
> {
  constructor(
    private readonly buyers: BillableBuyers,
    private readonly articles: BillableArticles,
  ) {}

  execute({ buyer, text }: SearchBillableArticlesQuery): Promise<BillableArticlesView> {
    return withCatalogueSnapshot(async () => ({
      articles: await this.articles.search(
        await this.buyers.resolve(buyer),
        text,
        BILLABLE_ARTICLES_LIMIT,
      ),
    }));
  }
}
