import { Controller, Get, Param, Query, Res } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import type { Response } from "express";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { Labelled } from "../../../catalogue/channels/index.js";
import { ExportStockMonthQuery, type StockMonthFile } from "../application/export-stock-month.js";
import {
  GetCurrentStockValueQuery,
  type CurrentStockValueView,
} from "../application/get-current-stock-value.js";
import {
  GetItemStockValueQuery,
  type ItemStockValueView,
} from "../application/get-item-stock-value.js";
import {
  GetPastStockValueQuery,
  type PastStockValueView,
} from "../application/get-past-stock-value.js";
import {
  GetStockValuationQuery,
  type StockValuationView,
} from "../application/get-stock-valuation.js";
import {
  ListCostVariancesQuery,
  type CostVariancesView,
} from "../application/list-cost-variances.js";
import { ListLossesQuery, type LossesView } from "../application/list-losses.js";
import { ListSalesCostsQuery, type SalesCostsView } from "../application/list-sales-costs.js";
import {
  currentBody,
  itemBody,
  lossesBody,
  pastBody,
  salesCostsBody,
  valuationBody,
  variancesBody,
  type CostVariancesBody,
  type CurrentStockValueBody,
  type ItemStockValueBody,
  type LossesBody,
  type PastStockValueBody,
  type SalesCostsBody,
  type StockValuationBody,
} from "./valuation-bodies.js";
import {
  dayQuerySchema,
  monthQuerySchema,
  pageQuerySchema,
  periodQuerySchema,
  type DayQuery,
  type MonthQuery,
  type PageQuery,
  type PeriodQuery,
} from "./valuation-payloads.js";

/**
 * **Ce que vaut le stock de la Folie Shop** (`plan-stock.md`, § 9.3) :
 * maintenant, à la fin d'un jour passé, et ce qui l'a fait bouger sur une
 * période ; les pertes et les écarts de coût un par un ; l'export d'un mois.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock-value/…`. Le coût est
 * une information de direction (§ 2) : le droit est `folie_shop_stock_value`.
 */
@Controller("admin/stock-value")
@AdminSurface("folie_shop_stock_value")
export class AdminStockValuationController {
  constructor(private readonly queries: QueryBus) {}

  @Get("current")
  @AgentRead("Ce que vaut le stock de la Folie Shop aujourd'hui, par emplacement et par article")
  async current(
    @Query(new ZodQuery(pageQuerySchema)) page: PageQuery,
  ): Promise<CurrentStockValueBody> {
    return currentBody(
      await this.queries.execute<GetCurrentStockValueQuery, CurrentStockValueView>(
        new GetCurrentStockValueQuery(page),
      ),
    );
  }

  @Get("items/:sku")
  @AgentRead("Ce que valent les pièces d'un article de la Folie Shop, et son coût moyen")
  async item(@Param("sku") sku: string): Promise<ItemStockValueBody> {
    return itemBody(
      await this.queries.execute<GetItemStockValueQuery, Labelled<ItemStockValueView>>(
        new GetItemStockValueQuery(sku),
      ),
    );
  }

  /** À la fin d'un jour de Paris passé (`?day=`). */
  @Get("past")
  @AgentRead("Ce que valait le stock de la Folie Shop à la fin d'un jour passé")
  async past(
    @Query(new ZodQuery(dayQuerySchema)) { day, ...page }: DayQuery,
  ): Promise<PastStockValueBody> {
    return pastBody(
      await this.queries.execute<GetPastStockValueQuery, PastStockValueView>(
        new GetPastStockValueQuery(day, page),
      ),
    );
  }

  /** Entrées, sorties, pertes, revalorisations, écarts et variation (`?from=&to=`, bornes comprises). */
  @Get("period")
  @AgentRead(
    "Ce qui a fait changer la valeur du stock de la Folie Shop entre deux jours : entrées, sorties, pertes",
  )
  async period(
    @Query(new ZodQuery(periodQuerySchema)) { from, to, ...page }: PeriodQuery,
  ): Promise<StockValuationBody> {
    return valuationBody(
      await this.queries.execute<GetStockValuationQuery, StockValuationView>(
        new GetStockValuationQuery({ from, to }, page),
      ),
    );
  }

  /** Ce que les pièces vendues avaient coûté ; jamais une marge, le prix de vente n'est pas ici. */
  @Get("sales-costs")
  @AgentRead(
    "Ce qu'avaient coûté les pièces vendues de la Folie Shop sur une période, sans la marge",
  )
  async salesCosts(
    @Query(new ZodQuery(periodQuerySchema)) { from, to, ...page }: PeriodQuery,
  ): Promise<SalesCostsBody> {
    return salesCostsBody(
      await this.queries.execute<ListSalesCostsQuery, SalesCostsView>(
        new ListSalesCostsQuery({ from, to }, page),
      ),
    );
  }

  @Get("losses")
  @AgentRead("Les pertes du stock de la Folie Shop sur une période, en détail et en valeur")
  async losses(
    @Query(new ZodQuery(periodQuerySchema)) { from, to, ...page }: PeriodQuery,
  ): Promise<LossesBody> {
    return lossesBody(
      await this.queries.execute<ListLossesQuery, LossesView>(
        new ListLossesQuery({ from, to }, page),
      ),
    );
  }

  @Get("variances")
  @AgentRead(
    "Les coûts de la Folie Shop connus après la réception que le stock n'a pas pris, sur une période",
  )
  async variances(
    @Query(new ZodQuery(periodQuerySchema)) { from, to, ...page }: PeriodQuery,
  ): Promise<CostVariancesBody> {
    return variancesBody(
      await this.queries.execute<ListCostVariancesQuery, CostVariancesView>(
        new ListCostVariancesQuery({ from, to }, page),
      ),
    );
  }

  /** Le CSV d'un mois fini (`?month=AAAA-MM`) : UTF-8 avec BOM, point-virgule, virgule décimale. */
  @Get("month-export")
  async monthExport(
    @Query(new ZodQuery(monthQuerySchema)) { month }: MonthQuery,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const file = await this.queries.execute<ExportStockMonthQuery, StockMonthFile>(
      new ExportStockMonthQuery(month),
    );
    // Posé après la lecture : un refus doit partir en JSON, l'écran en lit le message.
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(file.fileName, "folie-shop-stock.csv")),
    );
    return file.csv;
  }
}
