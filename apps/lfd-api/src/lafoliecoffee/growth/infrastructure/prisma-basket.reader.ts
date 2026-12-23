import {
  BASKET_TIER_FLOORS_CENTS,
  BASKET_TIERS,
  type BasketClientele,
} from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type {
  BasketFigureTally,
  BasketLineTally,
  BasketProductTally,
} from "../domain/basket/basket-tallies.js";
import { BasketReader } from "../domain/ports/basket.reader.js";
import type { DaySpan } from "../domain/revenue/revenue-periods.js";
import { LOCAL_PLACED_AT } from "./made-to-order-lines.sql.js";
import { revenueScope } from "./revenue-scope.sql.js";

/** La taille d'un panier, de la plus grande à la plus petite : la première atteinte gagne. */
const TIER = Prisma.sql`CASE ${Prisma.join(
  [...BASKET_TIERS]
    .reverse()
    .map(
      (tier) =>
        Prisma.sql`WHEN "b"."goods" >= ${BASKET_TIER_FLOORS_CENTS[tier]}::int THEN ${tier}::text`,
    ),
  " ",
)} END`;

/**
 * Les paniers des fenêtres demandées, un par commande : `"baskets" "b"`. Le
 * panier est `GOODS_HT` (`revenue-scope.sql.ts`) lu commande par commande.
 */
function baskets(spans: readonly DaySpan[], clientele: BasketClientele | null): Prisma.Sql {
  const froms = spans.map((span) => span.from).sort();
  const tos = spans.map((span) => span.to).sort();
  const windows = spans.map(
    (span, index) => Prisma.sql`(${index}::int, ${span.from}::date, ${span.to}::date)`,
  );
  return Prisma.sql`
    WITH "windows" ("span", "from", "to") AS (VALUES ${Prisma.join(windows)}),
    "baskets" AS (
      SELECT "w"."span", "o"."id", "o"."created_at",
        GREATEST(0, "o"."subtotal_cents" - "o"."discount_cents" - "o"."voucher_discount_cents") AS "goods"
      FROM "orders" "o"
      JOIN "windows" "w" ON ${LOCAL_PLACED_AT}::date BETWEEN "w"."from" AND "w"."to"
      ${revenueScope({ from: froms[0] ?? "", to: tos.at(-1) ?? "" })}
      ${clientele === null ? Prisma.empty : Prisma.sql`AND "o"."clientele"::text = ${clientele}`}
    )`;
}

/**
 * Les lignes de ces paniers, chacune ramenée à sa part du panier : une remise
 * de commande se répartit au prorata du montant des lignes. La famille est
 * celle du catalogue servi, comme les ventes par produit.
 */
const LINES = Prisma.sql`
  FROM "baskets" "b"
  JOIN "order_lines" "l" ON "l"."order_id" = "b"."id"
  JOIN (
    SELECT "t"."order_id", SUM("t"."line_total_cents") AS "cents"
    FROM "order_lines" "t"
    JOIN "baskets" "x" ON "x"."id" = "t"."order_id"
    GROUP BY 1
  ) "lines" ON "lines"."order_id" = "b"."id"
  LEFT JOIN "catalog_items" "ci" ON "ci"."sku" = "l"."sku"
  LEFT JOIN "catalog_categories" "cc" ON "cc"."id" = "ci"."category_id"`;

const LINE_GOODS = Prisma.sql`COALESCE(SUM(
  "l"."line_total_cents"::float8 * "b"."goods" / NULLIF("lines"."cents", 0)), 0)::float8`;

/** Tout s'additionne en base : ni les commandes ni leurs lignes ne sont chargées. */
@Injectable()
export class PrismaBasketReader extends BasketReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  figures(
    spans: readonly DaySpan[],
    clientele: BasketClientele | null,
  ): Promise<readonly BasketFigureTally[]> {
    return this.prisma.$queryRaw<BasketFigureTally[]>(Prisma.sql`
      ${baskets(spans, clientele)},
      "sized" AS (SELECT "b"."span", "b"."goods", ${TIER} AS "tier" FROM "baskets" "b")
      SELECT "span", "tier",
        COUNT(*)::int AS "orders",
        SUM("goods")::float8 AS "goodsHtCents",
        (percentile_cont(0.5) WITHIN GROUP (ORDER BY "goods"))::float8 AS "medianHtCents"
      FROM "sized"
      GROUP BY GROUPING SETS (("span"), ("span", "tier"))`);
  }

  familyLines(
    spans: readonly DaySpan[],
    clientele: BasketClientele | null,
  ): Promise<readonly BasketLineTally[]> {
    return this.prisma.$queryRaw<BasketLineTally[]>(Prisma.sql`
      ${baskets(spans, clientele)}
      SELECT "b"."span", "ci"."category_id" AS "familyId", "cc"."name" AS "familyName",
        ${LINE_GOODS} AS "goodsHtCents"
      ${LINES}
      GROUP BY 1, 2, 3`);
  }

  productLines(
    spans: readonly DaySpan[],
    clientele: BasketClientele | null,
  ): Promise<readonly BasketProductTally[]> {
    return this.prisma.$queryRaw<BasketProductTally[]>(Prisma.sql`
      ${baskets(spans, clientele)}
      SELECT "b"."span", "l"."sku", ${TIER} AS "tier",
        "ci"."category_id" AS "familyId", "cc"."name" AS "familyName",
        (array_agg("l"."product_name_snapshot"
          ORDER BY "b"."created_at" DESC, "l"."id" DESC))[1] AS "name",
        ${LINE_GOODS} AS "goodsHtCents"
      ${LINES}
      GROUP BY 1, 2, 3, 4, 5`);
  }
}
