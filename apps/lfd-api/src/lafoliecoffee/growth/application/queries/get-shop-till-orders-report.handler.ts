import {
  SHOP_TILL_ORDERS_MAX_PERIOD_DAYS,
  type ShopTillOrdersReportView,
} from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { outsideSettlementGroupsOf } from "../../domain/shop-till/outside-settlement-groups.js";
import {
  ShopTillOrdersPeriod,
  shopTillOrdersRowsOf,
} from "../../domain/shop-till/shop-till-orders-report.js";
import { ShopTillOrdersReader } from "../../domain/ports/shop-till-orders.reader.js";
import { GetShopTillOrdersReportQuery } from "./get-shop-till-orders-report.query.js";

/**
 * **Les commandes notées au comptoir, réglées hors système** — le suivi à
 * part du CA web (`commande-particulier-reglee-en-boutique.md`, § 8.4) : la période
 * est validée par le domaine AVANT toute lecture, puis les commandes sont
 * ventilées par mode (et par application), et rangées par jour et par point.
 * `rows` garde le seul `shop_till`, le sens que lit le front déjà servi. Des
 * montants commandés, jamais encaissés.
 */
@QueryHandler(GetShopTillOrdersReportQuery)
export class GetShopTillOrdersReportHandler implements IQueryHandler<
  GetShopTillOrdersReportQuery,
  ShopTillOrdersReportView
> {
  constructor(private readonly reader: ShopTillOrdersReader) {}

  async execute(query: GetShopTillOrdersReportQuery): Promise<ShopTillOrdersReportView> {
    const period = ShopTillOrdersPeriod.of(query.from, query.to, SHOP_TILL_ORDERS_MAX_PERIOD_DAYS);
    const entries = await this.reader.entries(period.from, period.to);
    return {
      from: period.from,
      to: period.to,
      rows: shopTillOrdersRowsOf(entries.filter((entry) => entry.mode === "shop_till")),
      groups: outsideSettlementGroupsOf(entries),
    };
  }
}
