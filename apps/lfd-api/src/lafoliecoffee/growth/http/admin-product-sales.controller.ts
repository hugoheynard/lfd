import {
  DEFAULT_REVENUE_PERIOD,
  productSalesQuerySchema,
  type ProductSalesQuery,
  type ProductSalesView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetProductSalesQuery } from "../application/queries/get-product-sales.query.js";

/**
 * **Les ventes par produit** — `GET /admin/growth/products`
 * (`documentation/commandes/les-ventes-par-produit.md`), sous `b2b_growth`,
 * le droit de toutes les vues de l'espace Analytics.
 */
@Controller("admin/growth/products")
@AdminSurface("b2b_growth")
export class AdminProductSalesController {
  constructor(private readonly queries: QueryBus) {}

  /** Le mois en cours par défaut, un mois passé (`month`), ou 30, 90, 365 jours glissants. */
  @Get()
  @AgentRead("Les ventes par produit et par famille d'un mois ou d'une période glissante")
  read(
    @Query(new ZodQuery(productSalesQuerySchema)) query: ProductSalesQuery,
  ): Promise<ProductSalesView> {
    return this.queries.execute<GetProductSalesQuery, ProductSalesView>(
      new GetProductSalesQuery(
        query.period ?? DEFAULT_REVENUE_PERIOD,
        query.month,
        query.clientele ?? null,
      ),
    );
  }
}
