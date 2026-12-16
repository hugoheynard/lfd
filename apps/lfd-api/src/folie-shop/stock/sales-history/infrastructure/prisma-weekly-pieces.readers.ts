import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { StockDayRange } from "../../channels/stock-valuation.reader.js";
import {
  ReceivedPiecesReader,
  SoldPiecesReader,
  type WeeklyPieces,
} from "../../channels/weekly-pieces.readers.js";
import { SHOP_SALES_SOURCE_TYPE } from "../../shop-sales/domain/services/shop-sales-posting.js";

/**
 * Le jour de Paris d'un mouvement `m`, joint aux lots de ventes `s` : celui de
 * la vente pour une vente de boutique, celui du geste pour le reste.
 */
export const MOVEMENT_DAY = Prisma.sql`COALESCE(s."sold_on", (m."occurred_at" AT TIME ZONE 'Europe/Paris')::date)`;

/** Le lot de ventes d'où vient un mouvement `m`, quand c'en est un. */
export const SHOP_SALES_OF_MOVEMENT = Prisma.sql`LEFT JOIN "folie_shop"."stock_shop_sales" s
  ON m."source_type" = ${SHOP_SALES_SOURCE_TYPE} AND s."id" = m."source_id"`;

@Injectable()
export class PrismaSoldPiecesReader extends SoldPiecesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  soldOver(skus: readonly string[], days: StockDayRange): Promise<readonly WeeklyPieces[]> {
    const reasons = Prisma.sql`m."reason" IN ('sale', 'shop_sales')`;
    return weeklyPieces(this.prisma, { skus, days, reasons, sign: -1 });
  }
}

@Injectable()
export class PrismaReceivedPiecesReader extends ReceivedPiecesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  receivedOver(skus: readonly string[], days: StockDayRange): Promise<readonly WeeklyPieces[]> {
    const reasons = Prisma.sql`m."reason" IN ('receipt', 'receipt_damaged')`;
    return weeklyPieces(this.prisma, { skus, days, reasons, sign: 1 });
  }
}

interface WeeklyDemand {
  readonly skus: readonly string[];
  readonly days: StockDayRange;
  readonly reasons: Prisma.Sql;
  /** Une sortie est négative au registre. */
  readonly sign: 1 | -1;
}

async function weeklyPieces(
  prisma: PrismaService,
  { skus, days, reasons, sign }: WeeklyDemand,
): Promise<readonly WeeklyPieces[]> {
  if (skus.length === 0 || days.from > days.to) {
    return [];
  }
  return prisma.$queryRaw<WeeklyPieces[]>`
    SELECT "sku", to_char(date_trunc('week', "day"), 'YYYY-MM-DD') AS "monday",
           (SUM("delta") * ${sign}::int)::int AS "pieces"
    FROM (
      SELECT m."item_ref" AS "sku", m."delta", ${MOVEMENT_DAY} AS "day"
      FROM "folie_shop"."stock_movement" m ${SHOP_SALES_OF_MOVEMENT}
      WHERE m."item_ref" = ANY(${[...skus]}::text[]) AND ${reasons}
    ) moved
    WHERE "day" BETWEEN ${days.from}::date AND ${days.to}::date
    GROUP BY 1, 2
    ORDER BY "sku" COLLATE "C", "monday"`;
}
