import {
  DEFAULT_DORMANT_DAYS,
  DEFAULT_REVENUE_GRAIN,
  DEFAULT_REVENUE_PERIOD,
  dormantProductsQuerySchema,
  productClientsQuerySchema,
  productTrendQuerySchema,
  type DormantProductsQuery,
  type DormantProductsView,
  type ProductClientsQuery,
  type ProductClientsView,
  type ProductTrendQuery,
  type ProductTrendView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Param, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetDormantProductsQuery } from "../application/queries/get-dormant-products.query.js";
import { GetProductClientsQuery } from "../application/queries/get-product-clients.query.js";
import { GetProductTrendQuery } from "../application/queries/get-product-trend.query.js";

/**
 * **Un produit dans le temps, ses clients, et ce qui dort au catalogue** —
 * sous `admin/growth/products`, `b2b_growth` comme toute l'analytics
 * (`documentation/commandes/les-ventes-par-produit.md`).
 */
@Controller("admin/growth/products")
@AdminSurface("b2b_growth")
export class AdminProductTrendController {
  constructor(private readonly queries: QueryBus) {}

  /** Les produits servis jamais commandés, ou plus depuis `days` jours (30 par défaut). */
  @Get("dormant")
  @AgentRead("Les produits servis au catalogue jamais commandés ou plus commandés depuis N jours")
  dormant(
    @Query(new ZodQuery(dormantProductsQuerySchema)) query: DormantProductsQuery,
  ): Promise<DormantProductsView> {
    return this.queries.execute<GetDormantProductsQuery, DormantProductsView>(
      new GetDormantProductsQuery(query.days ?? DEFAULT_DORMANT_DAYS),
    );
  }

  /** 404 si le SKU n'a ni ligne de commande ni article au catalogue. */
  @Get(":sku/bars")
  @AgentRead("Les ventes d'un produit en barres, par jour, semaine ou mois")
  bars(
    @Param("sku") sku: string,
    @Query(new ZodQuery(productTrendQuerySchema)) query: ProductTrendQuery,
  ): Promise<ProductTrendView> {
    return this.queries.execute<GetProductTrendQuery, ProductTrendView>(
      new GetProductTrendQuery(sku, query.grain ?? DEFAULT_REVENUE_GRAIN, query.clientele ?? null),
    );
  }

  /** 404 si le SKU n'a ni ligne de commande ni article au catalogue. */
  @Get(":sku/clients")
  @AgentRead(
    "Les clients d'un produit sur un mois ou une période glissante, du plus gros au plus petit",
  )
  clients(
    @Param("sku") sku: string,
    @Query(new ZodQuery(productClientsQuerySchema)) query: ProductClientsQuery,
  ): Promise<ProductClientsView> {
    return this.queries.execute<GetProductClientsQuery, ProductClientsView>(
      new GetProductClientsQuery(
        sku,
        query.period ?? DEFAULT_REVENUE_PERIOD,
        query.month,
        query.clientele ?? null,
      ),
    );
  }
}
