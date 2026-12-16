import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { LastCounts, type LastCount } from "../domain/ports/last-counts.js";

@Injectable()
export class PrismaLastCounts extends LastCounts {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async at(locationId: string): Promise<readonly LastCount[]> {
    const rows = await this.prisma.folieShopStockLastCount.findMany({
      where: { locationId },
      select: { itemRef: true, countedAt: true },
    });
    return rows.map(({ itemRef, countedAt }) => ({ sku: itemRef, countedAt }));
  }

  /** Une instruction, dans l'ordre des SKU : deux validations croisées ne s'interbloquent pas. */
  async record(locationId: string, countId: string, counts: readonly LastCount[]): Promise<void> {
    if (counts.length === 0) {
      return;
    }
    const rows = [...counts].sort((a, b) => compareCodes(a.sku, b.sku));
    await this.prisma.$executeRaw`
      INSERT INTO "folie_shop"."stock_last_count" ("location_id", "item_ref", "count_id", "counted_at")
      SELECT ${locationId}, c."item_ref", ${countId}, c."counted_at"
      FROM unnest(${rows.map((row) => row.sku)}::text[],
                  ${rows.map((row) => row.countedAt)}::timestamptz[]) AS c("item_ref", "counted_at")
      ON CONFLICT ("location_id", "item_ref") DO UPDATE
        SET "count_id" = EXCLUDED."count_id", "counted_at" = EXCLUDED."counted_at"
        WHERE "stock_last_count"."counted_at" < EXCLUDED."counted_at"`;
  }
}
