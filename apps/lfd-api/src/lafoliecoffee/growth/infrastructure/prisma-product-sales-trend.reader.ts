import type { BasketClientele } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ProductSalesTrendReader } from "../domain/ports/product-sales-trend.reader.js";
import type { ProductSpanTally } from "../domain/product-sales/product-sales-trend.js";
import type { DaySpan } from "../domain/revenue/revenue-periods.js";
import { LOCAL_PLACED_AT } from "./made-to-order-lines.sql.js";
import { clienteleScope, revenueScope, SOLD_LINE } from "./revenue-scope.sql.js";

/** Une requête pour toute la fenêtre : la base additionne, aucune ligne n'est chargée. */
@Injectable()
export class PrismaProductSalesTrendReader extends ProductSalesTrendReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async spanTallies(
    spans: readonly DaySpan[],
    clientele: BasketClientele | null,
  ): Promise<readonly ProductSpanTally[]> {
    const [first] = spans;
    const last = spans.at(-1);
    if (first === undefined || last === undefined) {
      return [];
    }
    const windows = spans.map(
      (span, index) => Prisma.sql`(${index}::int, ${span.from}::date, ${span.to}::date)`,
    );
    return this.prisma.$queryRaw<ProductSpanTally[]>(Prisma.sql`
      SELECT "w"."span", "l"."sku",
        (array_agg("l"."product_name_snapshot"
          ORDER BY "o"."created_at" DESC, "l"."id" DESC))[1] AS "name",
        "ci"."category_id" AS "familyId", "cc"."name" AS "familyName",
        SUM("l"."line_total_cents")::int AS "revenueHtCents"
      FROM "order_lines" "l"
      JOIN "orders" "o" ON "o"."id" = "l"."order_id"
      JOIN (VALUES ${Prisma.join(windows)}) AS "w" ("span", "from", "to")
        ON ${LOCAL_PLACED_AT}::date BETWEEN "w"."from" AND "w"."to"
      LEFT JOIN "catalog_items" "ci" ON "ci"."sku" = "l"."sku"
      LEFT JOIN "catalog_categories" "cc" ON "cc"."id" = "ci"."category_id"
      ${revenueScope({ from: first.from, to: last.to })}
      ${clienteleScope(clientele)}
        AND ${SOLD_LINE}
      GROUP BY 1, 2, 4, 5`);
  }
}
