import {
  DEFAULT_BASKET_GRAIN,
  DEFAULT_REVENUE_PERIOD,
  productCompanionsQuerySchema,
  productSalesTrendQuerySchema,
  productSearchQuerySchema,
  type ProductCompanionsQuery,
  type ProductCompanionsView,
  type ProductSalesTrendQuery,
  type ProductSalesTrendView,
  type ProductSearchQuery,
  type ProductSearchView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Param, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetProductCompanionsQuery } from "../application/queries/get-product-companions.query.js";
import { GetProductSalesTrendQuery } from "../application/queries/get-product-sales-trend.query.js";
import { SearchProductsQuery } from "../application/queries/search-products.query.js";

/**
 * **L'évolution des ventes, ce qui s'achète ensemble, et la recherche d'un
 * produit** — sous `admin/growth/products`, `b2b_growth` comme toute
 * l'analytics (`documentation/commandes/les-ventes-par-produit.md`).
 */
@Controller("admin/growth/products")
@AdminSurface("b2b_growth")
export class AdminProductInsightsController {
  constructor(private readonly queries: QueryBus) {}

  /** Huit semaines ou douze mois, la fenêtre des barres du chiffre d'affaires. */
  @Get("trend")
  @AgentRead("L'évolution des ventes par famille et par produit, par semaine ou par mois")
  trend(
    @Query(new ZodQuery(productSalesTrendQuerySchema)) query: ProductSalesTrendQuery,
  ): Promise<ProductSalesTrendView> {
    return this.queries.execute<GetProductSalesTrendQuery, ProductSalesTrendView>(
      new GetProductSalesTrendQuery(query.grain ?? DEFAULT_BASKET_GRAIN, query.clientele ?? null),
    );
  }

  /** Les produits vendus ou servis dont le nom ou le SKU porte tous les mots. */
  @Get("search")
  @AgentRead("Chercher un produit vendu par son nom ou son SKU pour lire ses statistiques")
  search(
    @Query(new ZodQuery(productSearchQuerySchema)) query: ProductSearchQuery,
  ): Promise<ProductSearchView> {
    return this.queries.execute<SearchProductsQuery, ProductSearchView>(
      new SearchProductsQuery(query.q),
    );
  }

  /** 404 si le SKU n'a ni ligne de commande ni article au catalogue. */
  @Get(":sku/companions")
  @AgentRead("Les articles achetés dans les mêmes commandes qu'un produit")
  companions(
    @Param("sku") sku: string,
    @Query(new ZodQuery(productCompanionsQuerySchema)) query: ProductCompanionsQuery,
  ): Promise<ProductCompanionsView> {
    return this.queries.execute<GetProductCompanionsQuery, ProductCompanionsView>(
      new GetProductCompanionsQuery(
        sku,
        query.period ?? DEFAULT_REVENUE_PERIOD,
        query.month,
        query.clientele ?? null,
      ),
    );
  }
}
