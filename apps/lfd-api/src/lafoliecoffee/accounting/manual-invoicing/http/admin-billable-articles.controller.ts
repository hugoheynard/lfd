import {
  priceCompanyArticlesPayloadSchema,
  priceOneOffArticlesPayloadSchema,
  searchCompanyArticlesPayloadSchema,
  searchOneOffArticlesPayloadSchema,
  type BillableArticlePricesView,
  type BillableArticlesView,
  type PriceCompanyArticlesPayload,
  type PriceOneOffArticlesPayload,
  type SearchCompanyArticlesPayload,
  type SearchOneOffArticlesPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import {
  AdminSurface,
  RequireAlsoPermission,
  RequirePermission,
} from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { BillableBuyerRequest } from "../application/billable-buyers.js";
import { PriceBillableArticlesQuery } from "../application/queries/price-billable-articles.query.js";
import { SearchBillableArticlesQuery } from "../application/queries/search-billable-articles.query.js";

/**
 * Surface **staff** des articles des catalogues dans la facture libre
 * (`plan-articles-de-la-facture-libre.md`, § 2.4). Les routes d'un client
 * montrent son tarif négocié : elles demandent aussi `b2b_pricing:read`.
 */
@Controller("admin/accounting/manual-invoices/articles")
@AdminSurface("manual_invoices")
export class AdminBillableArticlesController {
  constructor(private readonly queries: QueryBus) {}

  /** Les articles proposés à ce client. `404` : inconnu ; `409` : compte fermé. */
  @Post("company/search")
  @Idempotent("lecture en POST : la saisie voyage dans le corps, rien n'est écrit")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("manual_invoices:read")
  @RequireAlsoPermission("b2b_pricing:read")
  searchForCompany(
    @Body(new ZodBody(searchCompanyArticlesPayloadSchema)) payload: SearchCompanyArticlesPayload,
  ): Promise<BillableArticlesView> {
    return this.search({ kind: "company", companyId: payload.companyId }, payload.text);
  }

  /** Les prix de ce client, comme s'il commandait maintenant. */
  @Post("company/prices")
  @Idempotent("lecture en POST : la saisie voyage dans le corps, rien n'est écrit")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("manual_invoices:read")
  @RequireAlsoPermission("b2b_pricing:read")
  pricesForCompany(
    @Body(new ZodBody(priceCompanyArticlesPayloadSchema)) payload: PriceCompanyArticlesPayload,
  ): Promise<BillableArticlePricesView> {
    return this.prices({ kind: "company", companyId: payload.companyId }, payload.lines);
  }

  /** Les articles proposés à un acheteur ponctuel : rayon pro, ou public pour un particulier. */
  @Post("one-off/search")
  @Idempotent("lecture en POST : la saisie voyage dans le corps, rien n'est écrit")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("manual_invoices:read")
  searchForOneOff(
    @Body(new ZodBody(searchOneOffArticlesPayloadSchema)) payload: SearchOneOffArticlesPayload,
  ): Promise<BillableArticlesView> {
    return this.search(payload.buyer, payload.text);
  }

  /** Les prix d'un acheteur ponctuel : aucun tarif négocié. */
  @Post("one-off/prices")
  @Idempotent("lecture en POST : la saisie voyage dans le corps, rien n'est écrit")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("manual_invoices:read")
  pricesForOneOff(
    @Body(new ZodBody(priceOneOffArticlesPayloadSchema)) payload: PriceOneOffArticlesPayload,
  ): Promise<BillableArticlePricesView> {
    return this.prices(payload.buyer, payload.lines);
  }

  private search(buyer: BillableBuyerRequest, text: string): Promise<BillableArticlesView> {
    return this.queries.execute<SearchBillableArticlesQuery, BillableArticlesView>(
      new SearchBillableArticlesQuery(buyer, text),
    );
  }

  private prices(
    buyer: BillableBuyerRequest,
    lines: PriceBillableArticlesQuery["lines"],
  ): Promise<BillableArticlePricesView> {
    return this.queries.execute<PriceBillableArticlesQuery, BillableArticlePricesView>(
      new PriceBillableArticlesQuery(buyer, lines),
    );
  }
}
