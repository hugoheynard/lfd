import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { FindArticlesByCodeQuery, type CodeLookup } from "../application/find-articles-by-code.js";

const CODES_MAX = 200;
const CODE_MAX_LENGTH = 64;

const code = z.string().trim().min(1).max(CODE_MAX_LENGTH);

/** `?code=A&code=B` ; un seul `code` arrive en texte, pas en liste. */
const codesQuerySchema = z.strictObject({
  code: z
    .union([code, z.array(code).min(1).max(CODES_MAX)])
    .transform((value) => [...new Set(typeof value === "string" ? [value] : value)]),
});
type CodesQuery = z.infer<typeof codesQuerySchema>;

/**
 * **Du code à l'article** (`plan-stock.md`, § 6), pour les écrans qui scannent
 * hors d'un comptage.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/articles/by-code`.
 */
@Controller("admin/stock/articles")
@AdminSurface("folie_shop_stock")
export class AdminStockArticlesController {
  constructor(private readonly queries: QueryBus) {}

  @Get("by-code")
  byCode(@Query(new ZodQuery(codesQuerySchema)) query: CodesQuery): Promise<readonly CodeLookup[]> {
    return this.queries.execute<FindArticlesByCodeQuery, readonly CodeLookup[]>(
      new FindArticlesByCodeQuery(query.code),
    );
  }
}
