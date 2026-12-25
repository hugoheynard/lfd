import type { BasketClientele } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ProductTrendReader } from "../domain/ports/product-trend.reader.js";
import type { ProductDayTally } from "../domain/product-trend/product-trend.js";
import type { DaySpan } from "../domain/revenue/revenue-periods.js";
import { LOCAL_PLACED_AT } from "./made-to-order-lines.sql.js";
import { productNameOf } from "./product-trend-name.sql.js";
import { clienteleScope, revenueScope, SOLD_LINE } from "./revenue-scope.sql.js";

/** Les lignes d'un produit jour par jour, en `GROUP BY` côté base (index `order_lines(sku)`). */
@Injectable()
export class PrismaProductTrendReader extends ProductTrendReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  nameOf(sku: string): Promise<string | null> {
    return productNameOf(this.prisma, sku);
  }

  dayTallies(
    sku: string,
    span: DaySpan,
    clientele: BasketClientele | null,
  ): Promise<readonly ProductDayTally[]> {
    return this.prisma.$queryRaw<ProductDayTally[]>(Prisma.sql`
      SELECT
        to_char(${LOCAL_PLACED_AT}::date, 'YYYY-MM-DD') AS "day",
        COUNT(DISTINCT "o"."id")::int AS "orders",
        COALESCE(SUM("l"."quantity") FILTER (WHERE "l"."sale_unit" <> 'weight'), 0)::int AS "pieces",
        COALESCE(SUM("l"."quantity") FILTER (WHERE "l"."sale_unit" = 'weight'), 0)::int AS "weightGrams",
        SUM("l"."line_total_cents")::int AS "revenueHtCents"
      FROM "order_lines" "l"
      JOIN "orders" "o" ON "o"."id" = "l"."order_id"
      ${revenueScope(span)}
        ${clienteleScope(clientele)}
        AND "l"."sku" = ${sku}
        AND ${SOLD_LINE}
      GROUP BY 1
      ORDER BY 1`);
  }
}
