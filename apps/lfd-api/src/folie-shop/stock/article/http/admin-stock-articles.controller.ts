import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { z } from "zod";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { FindArticlesByCodeQuery, type CodeLookup } from "../application/find-articles-by-code.js";
import { GetArticleLabelsQuery, type PrintedLabel } from "../application/get-article-labels.js";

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

/** `?sku=A&sku=B`, sous la même borne. */
const labelsQuerySchema = z.strictObject({ sku: codesQuerySchema.shape.code });
type LabelsQuery = z.infer<typeof labelsQuerySchema>;

/**
 * **Du code à l'article, et de l'article à son étiquette** (`plan-stock.md`,
 * § 6). Le prix d'une étiquette est le prix de vente, public : il n'est pas la
 * valeur du stock, et ne demande pas son droit.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/articles/…`.
 */
@Controller("admin/stock/articles")
@AdminSurface("folie_shop_stock")
export class AdminStockArticlesController {
  constructor(private readonly queries: QueryBus) {}

  @Get("by-code")
  @AgentRead("Quel article de la Folie Shop porte un code-barres ou une référence lus")
  byCode(@Query(new ZodQuery(codesQuerySchema)) query: CodesQuery): Promise<readonly CodeLookup[]> {
    return this.queries.execute<FindArticlesByCodeQuery, readonly CodeLookup[]>(
      new FindArticlesByCodeQuery(query.code),
    );
  }

  @Get("labels")
  @AgentRead("Le prix et le code-barres des articles de la Folie Shop à étiqueter")
  labels(
    @Query(new ZodQuery(labelsQuerySchema)) query: LabelsQuery,
  ): Promise<readonly PrintedLabel[]> {
    return this.queries.execute<GetArticleLabelsQuery, readonly PrintedLabel[]>(
      new GetArticleLabelsQuery(query.sku),
    );
  }
}
