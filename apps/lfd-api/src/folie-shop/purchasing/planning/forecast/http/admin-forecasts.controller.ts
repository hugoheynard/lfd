import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../../../platform/shared/http/zod-body.pipe.js";
import { ListForecastsQuery, type ForecastsView } from "../application/list-forecasts.js";
import { forecastsQuerySchema, type ForecastsQuery } from "./forecast-payloads.js";

/**
 * **Les prévisions** (`plan-stock.md`, § 10.3) : vitesse de vente, couverture
 * et fiabilité, par article et par point de vente. Des pièces, aucun montant.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/purchasing/forecasts`.
 */
@Controller("admin/purchasing/forecasts")
@AdminSurface("folie_shop_purchasing")
export class AdminForecastsController {
  constructor(private readonly queries: QueryBus) {}

  /** Par SKU, une page à la fois ; `?categoryId=` pour une catégorie. */
  @Get()
  list(
    @Query(new ZodQuery(forecastsQuerySchema)) { categoryId, offset, limit }: ForecastsQuery,
  ): Promise<ForecastsView> {
    return this.queries.execute<ListForecastsQuery, ForecastsView>(
      new ListForecastsQuery(categoryId ?? null, { offset, limit }),
    );
  }
}
