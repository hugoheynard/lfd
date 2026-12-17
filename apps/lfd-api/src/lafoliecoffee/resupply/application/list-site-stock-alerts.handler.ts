import type { SiteStockAlertsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StockAlertReader } from "../domain/stock-alert.reader.js";
import { ListSiteStockAlertsQuery } from "./list-site-stock-alerts.query.js";
import { stockAlertView } from "./stock-alert-view.js";
import { ResupplySiteLabels } from "../domain/resupply-site-labels.js";
import { requireKnownSite } from "./known-site-support.js";

/** Sert la page Réassort du comptoir : les alertes vivantes du point, sans échéance. */
@QueryHandler(ListSiteStockAlertsQuery)
export class ListSiteStockAlertsHandler implements IQueryHandler<
  ListSiteStockAlertsQuery,
  SiteStockAlertsView
> {
  constructor(
    private readonly reader: StockAlertReader,
    private readonly sites: ResupplySiteLabels,
  ) {}

  async execute(query: ListSiteStockAlertsQuery): Promise<SiteStockAlertsView> {
    const alerts = await this.reader.liveForSite(query.siteId);
    if (alerts.length === 0) {
      await requireKnownSite(this.sites, query.siteId);
    }
    return { siteId: query.siteId, alerts: alerts.map(stockAlertView) };
  }
}
