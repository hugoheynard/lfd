import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ProductSalesReader } from "../domain/ports/product-sales.reader.js";
import type {
  GoodsTally,
  ProductSalesTally,
} from "../domain/product-sales/product-sales-report.js";
import type { RevenuePeriods } from "../domain/revenue/revenue-periods.js";
import { LOCAL_PLACED_AT } from "./made-to-order-lines.sql.js";
import { GOODS_HT, revenueScope } from "./revenue-scope.sql.js";

/** `current` ou `previous`, d'après le jour de passation à Paris. */
function periodSide({ current }: RevenuePeriods): Prisma.Sql {
  return Prisma.sql`CASE WHEN ${LOCAL_PLACED_AT}::date >= ${current.from}::date
    THEN 'current' ELSE 'previous' END`;
}

/**
 * Les deux périodes, sous le périmètre du CA. Le mois en cours se compare aux
 * mêmes jours du mois d'avant : les jours entre les deux sont écartés.
 */
function bothPeriods(periods: RevenuePeriods): Prisma.Sql {
  const { current, previous } = periods;
  return Prisma.sql`${revenueScope({ from: previous.from, to: current.to })}
    AND (${LOCAL_PLACED_AT}::date >= ${current.from}::date
      OR ${LOCAL_PLACED_AT}::date <= ${previous.to}::date)`;
}

/**
 * Les ventes par produit : deux requêtes `GROUP BY` côté base — une année de
 * lignes n'est jamais chargée. La famille est celle du catalogue servi
 * (`catalog_items` → `catalog_categories`, tous deux au commerce) ; un SKU
 * qu'il ne sert pas reste, sans famille.
 */
@Injectable()
export class PrismaProductSalesReader extends ProductSalesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  productTallies(periods: RevenuePeriods): Promise<readonly ProductSalesTally[]> {
    return this.prisma.$queryRaw<ProductSalesTally[]>(Prisma.sql`
      SELECT
        ${periodSide(periods)} AS "period",
        "l"."sku" AS "sku",
        (array_agg("l"."product_name_snapshot"
          ORDER BY "o"."created_at" DESC, "l"."id" DESC))[1] AS "name",
        "ci"."category_id" AS "familyId",
        "cc"."name" AS "familyName",
        COUNT(DISTINCT "o"."id")::int AS "orders",
        COALESCE(SUM("l"."quantity") FILTER (WHERE "l"."sale_unit" <> 'weight'), 0)::int AS "pieces",
        COALESCE(SUM("l"."quantity") FILTER (WHERE "l"."sale_unit" = 'weight'), 0)::int AS "weightGrams",
        SUM("l"."line_total_cents")::int AS "revenueHtCents"
      FROM "order_lines" "l"
      JOIN "orders" "o" ON "o"."id" = "l"."order_id"
      LEFT JOIN "catalog_items" "ci" ON "ci"."sku" = "l"."sku"
      LEFT JOIN "catalog_categories" "cc" ON "cc"."id" = "ci"."category_id"
      ${bothPeriods(periods)}
      GROUP BY 1, 2, 4, 5`);
  }

  goodsTallies(periods: RevenuePeriods): Promise<readonly GoodsTally[]> {
    return this.prisma.$queryRaw<GoodsTally[]>(Prisma.sql`
      SELECT ${periodSide(periods)} AS "period", ${GOODS_HT} AS "goodsHtCents"
      FROM "orders" "o"
      ${bothPeriods(periods)}
      GROUP BY 1`);
  }
}
