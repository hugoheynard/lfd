import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { WeeklySalesReader, type LocationSales } from "../../channels/weekly-sales.reader.js";
import { MOVEMENT_DAY, SHOP_SALES_OF_MOVEMENT } from "./prisma-weekly-pieces.readers.js";

interface ShelfRow {
  readonly item_ref: string;
  readonly location_id: string;
  readonly location_name: string;
  readonly location_kind: "shop" | "online";
  readonly mondays: readonly string[];
  readonly sold: readonly number[];
  readonly stocked_out: readonly boolean[];
}

/**
 * Une instruction, une ligne par article et par point de vente.
 *
 * Le physique se relit au registre geste par geste (`gestures`) et non
 * mouvement par mouvement : un rangement retire puis remet les mêmes pièces au
 * même instant, et passerait pour une rupture. Chaque solde tient jusqu'au
 * geste suivant ; une semaine est en rupture si un solde nul l'a touchée, ou si
 * elle a commencé avant la première entrée. Les semaines vont de minuit à
 * minuit à Paris : celle du changement d'heure y entre entière.
 */
@Injectable()
export class PrismaWeeklySalesReader extends WeeklySalesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async weeksOf(
    skus: readonly string[],
    { first, last }: { readonly first: string; readonly last: string },
  ): Promise<readonly LocationSales[]> {
    if (skus.length === 0) {
      return [];
    }
    const rows = await this.prisma.$queryRaw<ShelfRow[]>`
      WITH "weeks" AS (
        SELECT w::date AS "monday",
               w::date::timestamp AT TIME ZONE 'Europe/Paris' AS "starts",
               (w::date + 7)::timestamp AT TIME ZONE 'Europe/Paris' AS "ends"
        FROM generate_series(${first}::date::timestamp, ${last}::date::timestamp, '7 days') w
      ), "moved" AS (
        SELECT m."location_id", m."item_ref", m."occurred_at", m."delta", m."reason"::text AS "reason",
               date_trunc('week', ${MOVEMENT_DAY})::date AS "monday"
        FROM "folie_shop"."stock_movement" m
        JOIN "folie_shop"."stock_location" l
          ON l."id" = m."location_id" AND l."kind" IN ('shop', 'online') AND l."status" = 'active'
        ${SHOP_SALES_OF_MOVEMENT}
        WHERE m."item_ref" = ANY(${[...skus]}::text[])
      ), "gestures" AS (
        SELECT "location_id", "item_ref", "occurred_at", SUM("delta") AS "delta"
        FROM "moved" GROUP BY 1, 2, 3
      ), "balances" AS (
        SELECT "location_id", "item_ref", "occurred_at" AS "since",
               SUM("delta") OVER w AS "on_hand",
               COALESCE(LEAD("occurred_at") OVER w, 'infinity') AS "until"
        FROM "gestures"
        WINDOW w AS (PARTITION BY "location_id", "item_ref" ORDER BY "occurred_at")
      ), "pairs" AS (
        SELECT "location_id", "item_ref", MIN("since") AS "opened" FROM "balances" GROUP BY 1, 2
      ), "empty" AS (
        SELECT DISTINCT b."location_id", b."item_ref", w."monday"
        FROM "balances" b
        JOIN "weeks" w ON b."since" < w."ends" AND b."until" > w."starts"
        WHERE b."on_hand" <= 0
      ), "sold" AS (
        SELECT "location_id", "item_ref", "monday", -SUM("delta")::int AS "pieces"
        FROM "moved" WHERE "reason" IN ('sale', 'shop_sales') GROUP BY 1, 2, 3
      )
      SELECT p."item_ref", p."location_id", l."name" AS "location_name", l."kind"::text AS "location_kind",
             array_agg(to_char(w."monday", 'YYYY-MM-DD') ORDER BY w."monday") AS "mondays",
             array_agg(COALESCE(s."pieces", 0) ORDER BY w."monday") AS "sold",
             array_agg(e."monday" IS NOT NULL OR p."opened" > w."starts" ORDER BY w."monday") AS "stocked_out"
      FROM "pairs" p
      CROSS JOIN "weeks" w
      JOIN "folie_shop"."stock_location" l ON l."id" = p."location_id"
      LEFT JOIN "sold" s USING ("location_id", "item_ref", "monday")
      LEFT JOIN "empty" e USING ("location_id", "item_ref", "monday")
      GROUP BY p."item_ref", p."location_id", l."name", l."kind"
      ORDER BY p."item_ref" COLLATE "C", l."name", p."location_id"`;
    return rows.map((row) => ({
      sku: row.item_ref,
      locationId: row.location_id,
      locationName: row.location_name,
      locationKind: row.location_kind,
      weeks: row.mondays.map((monday, index) => ({
        monday,
        sold: row.sold[index] ?? 0,
        stockedOut: row.stocked_out[index] ?? true,
      })),
    }));
  }
}
