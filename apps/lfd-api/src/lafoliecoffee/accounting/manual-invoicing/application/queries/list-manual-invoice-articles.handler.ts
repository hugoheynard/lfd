import type { ManualInvoiceArticlesView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ManualInvoiceArticleList } from "../../domain/ports/manual-invoice-article.repository.js";
import { ListManualInvoiceArticlesQuery } from "./list-manual-invoice-articles.query.js";

/** **Les articles de la facture libre** (`plan-facture-libre.md`, § 2.8), par code. */
@QueryHandler(ListManualInvoiceArticlesQuery)
export class ListManualInvoiceArticlesHandler implements IQueryHandler<
  ListManualInvoiceArticlesQuery,
  ManualInvoiceArticlesView
> {
  constructor(private readonly articles: ManualInvoiceArticleList) {}

  async execute(query: ListManualInvoiceArticlesQuery): Promise<ManualInvoiceArticlesView> {
    const articles = await this.articles.listed(query.includeArchived);
    return {
      articles: articles.map((article) => ({
        id: article.id,
        code: article.code,
        label: article.label,
        unitCode: article.unitCode,
        defaultUnitPriceMillicents: article.defaultUnitPriceMillicents,
        vatRatePercent: article.vatRatePercent,
        activityId: article.activityId,
        archivedAt: article.archivedAt?.toISOString() ?? null,
      })),
    };
  }
}
