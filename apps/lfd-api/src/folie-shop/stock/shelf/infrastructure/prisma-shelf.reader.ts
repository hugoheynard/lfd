import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { NO_LOT } from "../../ledger/domain/stock-item-ref.js";
import { ShelfReader } from "../domain/ports/shelf-reader.js";
import { ShelfBook, shelfKey, type Shelf, type ShelfHolding } from "../domain/shelf-book.js";

interface HoldingRow {
  readonly bin_id: string;
  readonly code: string;
  readonly founding: boolean;
  readonly item_ref: string;
  readonly location_id: string;
  readonly on_hand: number;
  readonly picked: number;
  readonly corrections: number;
  readonly last_moved_at: Date | null;
}

/** Adaptateur SQL : une instruction, donc un seul instant du solde et des cartons. */
@Injectable()
export class PrismaShelfReader extends ShelfReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async at(ownerId: string, skus?: readonly string[]): Promise<ShelfBook> {
    if (skus?.length === 0) {
      return new ShelfBook([]);
    }
    const only = skus === undefined ? Prisma.empty : Prisma.sql`AND "item_ref" = ANY(${[...skus]})`;
    const rows = await this.prisma.$queryRaw<HoldingRow[]>`
      WITH "held" AS (
        SELECT "bin_id", "item_ref", "location_id", "on_hand", 0 AS "picked"
        FROM "folie_shop"."stock_level"
        WHERE "lot_ref" = ${NO_LOT} ${only}
          AND "bin_id" IN (SELECT "id" FROM "folie_shop"."stock_bin" WHERE "location_id" = ${ownerId})
        UNION ALL
        SELECT p."bin_id", p."item_ref", t."origin_id", 0, p."quantity"
        FROM "folie_shop"."stock_transfer_pick" p
        JOIN "folie_shop"."stock_transfer" t ON t."id" = p."transfer_id" AND t."status" = 'prepared'
        WHERE p."bin_id" IN (SELECT "id" FROM "folie_shop"."stock_bin" WHERE "location_id" = ${ownerId})
          ${only}
      ), "shelf" AS (
        SELECT "bin_id", "item_ref", "location_id",
               SUM("on_hand")::int AS "on_hand", SUM("picked")::int AS "picked"
        FROM "held"
        GROUP BY "bin_id", "item_ref", "location_id"
      )
      SELECT s."bin_id", b."code", b."founding", s."item_ref", s."location_id",
             s."on_hand", s."picked", m."corrections",
             GREATEST(m."moved_at", (
               SELECT MAX(p."changed_at") FROM "folie_shop"."stock_pick_change" p
               WHERE p."bin_id" = s."bin_id" AND p."item_ref" = s."item_ref"
             )) AS "last_moved_at"
      FROM "shelf" s
      JOIN "folie_shop"."stock_bin" b ON b."id" = s."bin_id"
      CROSS JOIN LATERAL (
        SELECT COUNT(*) FILTER (WHERE "reason" = 'count_adjust')::int AS "corrections",
               MAX("occurred_at") FILTER (WHERE "delta" <> 0 AND "reason" <> 'allocate') AS "moved_at"
        FROM "folie_shop"."stock_movement"
        WHERE "item_ref" = s."item_ref" AND "lot_ref" = ${NO_LOT} AND "bin_id" = s."bin_id"
      ) m`;
    return new ShelfBook(shelvesOf(rows));
  }
}

function shelvesOf(rows: readonly HoldingRow[]): readonly Shelf[] {
  const byKey = new Map<string, Shelf & { readonly holdings: ShelfHolding[] }>();
  for (const row of rows) {
    const key = shelfKey(row.bin_id, row.item_ref);
    const shelf = byKey.get(key) ?? {
      binId: row.bin_id,
      binCode: row.code,
      founding: row.founding,
      sku: row.item_ref,
      corrections: row.corrections,
      lastMovedAt: row.last_moved_at,
      holdings: [],
    };
    shelf.holdings.push({
      locationId: row.location_id,
      onHand: row.on_hand,
      picked: row.picked,
    });
    byKey.set(key, shelf);
  }
  return [...byKey.values()].sort(
    (a, b) => compareCodes(a.binCode, b.binCode) || compareCodes(a.sku, b.sku),
  );
}
