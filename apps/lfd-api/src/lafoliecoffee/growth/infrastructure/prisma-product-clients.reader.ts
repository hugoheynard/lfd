import type { BasketClientele, ProductClient } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ProductClientsReader } from "../domain/ports/product-clients.reader.js";
import type { DaySpan } from "../domain/revenue/revenue-periods.js";
import { productNameOf } from "./product-trend-name.sql.js";
import { CLIENT_KEY, clienteleScope, revenueScope, SOLD_LINE } from "./revenue-scope.sql.js";

/**
 * Les clients d'un produit : la clé et le nom des meilleurs clients du
 * chiffre d'affaires (société, sinon la personne), les lignes du seul produit.
 */
@Injectable()
export class PrismaProductClientsReader extends ProductClientsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  nameOf(sku: string): Promise<string | null> {
    return productNameOf(this.prisma, sku);
  }

  clients(
    sku: string,
    span: DaySpan,
    limit: number,
    clientele: BasketClientele | null,
  ): Promise<readonly ProductClient[]> {
    return this.prisma.$queryRaw<ProductClient[]>(Prisma.sql`
      SELECT
        ${CLIENT_KEY} AS "clientKey",
        CASE WHEN "o"."company_id" IS NULL THEN 'person' ELSE 'company' END AS "kind",
        "o"."company_id" AS "companyId",
        MAX(CASE WHEN "o"."company_id" IS NULL
          THEN btrim("u"."first_name" || ' ' || "u"."last_name")
          ELSE COALESCE(NULLIF(btrim("c"."enseigne"), ''), "c"."raison_sociale") END) AS "name",
        COUNT(DISTINCT "o"."id")::int AS "orders",
        COALESCE(SUM("l"."quantity") FILTER (WHERE "l"."sale_unit" <> 'weight'), 0)::int AS "pieces",
        COALESCE(SUM("l"."quantity") FILTER (WHERE "l"."sale_unit" = 'weight'), 0)::int AS "weightGrams",
        SUM("l"."line_total_cents")::int AS "revenueHtCents"
      FROM "order_lines" "l"
      JOIN "orders" "o" ON "o"."id" = "l"."order_id"
      LEFT JOIN "companies" "c" ON "c"."id" = "o"."company_id"
      JOIN "users" "u" ON "u"."id" = "o"."placed_by_user_id"
      ${revenueScope(span)}
        ${clienteleScope(clientele)}
        AND "l"."sku" = ${sku}
        AND ${SOLD_LINE}
      GROUP BY 1, 2, 3
      ORDER BY "revenueHtCents" DESC, 1
      LIMIT ${limit}`);
  }
}
