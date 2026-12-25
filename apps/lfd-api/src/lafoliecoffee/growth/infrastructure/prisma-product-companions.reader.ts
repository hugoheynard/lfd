import type { BasketClientele, ProductCompanion } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  type CompanionOrders,
  ProductCompanionsReader,
} from "../domain/ports/product-companions.reader.js";
import type { DaySpan } from "../domain/revenue/revenue-periods.js";
import { productNameOf } from "./product-trend-name.sql.js";
import { clienteleScope, revenueScope, SOLD_LINE } from "./revenue-scope.sql.js";

/** Les commandes de la fenêtre, chacune disant si elle porte le produit : `"scoped"`. */
function scoped(sku: string, span: DaySpan, clientele: BasketClientele | null): Prisma.Sql {
  return Prisma.sql`
    WITH "scoped" AS (
      SELECT "o"."id", "o"."created_at", EXISTS (
        SELECT 1 FROM "order_lines" "x"
        WHERE "x"."order_id" = "o"."id" AND "x"."sku" = ${sku}
          AND "x"."gift_offer_id" IS NULL
      ) AS "has"
      FROM "orders" "o"
      ${revenueScope(span)}
      ${clienteleScope(clientele)}
    )`;
}

@Injectable()
export class PrismaProductCompanionsReader extends ProductCompanionsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  nameOf(sku: string): Promise<string | null> {
    return productNameOf(this.prisma, sku);
  }

  async orders(
    sku: string,
    span: DaySpan,
    clientele: BasketClientele | null,
  ): Promise<CompanionOrders> {
    const [row] = await this.prisma.$queryRaw<CompanionOrders[]>(Prisma.sql`
      ${scoped(sku, span, clientele)}
      SELECT COUNT(*)::int AS "allOrders",
        (COUNT(*) FILTER (WHERE "has"))::int AS "productOrders"
      FROM "scoped"`);
    return row ?? { allOrders: 0, productOrders: 0 };
  }

  companions(
    sku: string,
    span: DaySpan,
    clientele: BasketClientele | null,
    limit: number,
  ): Promise<readonly ProductCompanion[]> {
    return this.prisma.$queryRaw<ProductCompanion[]>(Prisma.sql`
      ${scoped(sku, span, clientele)}
      SELECT "l"."sku",
        (array_agg("l"."product_name_snapshot"
          ORDER BY "s"."created_at" DESC, "l"."id" DESC))[1] AS "name",
        (COUNT(DISTINCT "s"."id") FILTER (WHERE "s"."has"))::int AS "togetherOrders",
        COUNT(DISTINCT "s"."id")::int AS "orders"
      FROM "scoped" "s"
      JOIN "order_lines" "l" ON "l"."order_id" = "s"."id"
      WHERE "l"."sku" <> ${sku} AND ${SOLD_LINE}
      GROUP BY 1
      HAVING bool_or("s"."has")
      ORDER BY "togetherOrders" DESC, "orders", 1
      LIMIT ${limit}`);
  }
}
