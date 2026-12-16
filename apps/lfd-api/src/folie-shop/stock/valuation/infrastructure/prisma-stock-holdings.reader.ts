import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { StockLocationKind } from "../../location/domain/entities/stock-location.js";
import {
  StockHoldingsReader,
  type HeldPieces,
  type StockHolding,
} from "../domain/ports/stock-holdings.reader.js";

interface HoldingRow {
  readonly item_ref: string;
  readonly quantity: number;
  readonly value_millicents: bigint;
  readonly last_average_millicents: bigint | null;
  readonly location_id: string | null;
  readonly location_name: string | null;
  readonly location_kind: StockLocationKind | null;
  readonly on_hand: number | null;
}

@Injectable()
export class PrismaStockHoldingsReader extends StockHoldingsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  all(): Promise<readonly StockHolding[]> {
    return this.read(Prisma.sql`v."quantity" > 0`);
  }

  async one(sku: string): Promise<StockHolding | null> {
    const [holding] = await this.read(Prisma.sql`v."item_ref" = ${sku}`);
    return holding ?? null;
  }

  private async read(filter: Prisma.Sql): Promise<readonly StockHolding[]> {
    const rows = await this.prisma.$queryRaw<HoldingRow[]>`
      SELECT v."item_ref", v."quantity", v."value_millicents", v."last_average_millicents",
             l."id" AS "location_id", l."name" AS "location_name", l."kind"::text AS "location_kind",
             a."on_hand"
      FROM "folie_shop"."stock_value" v
      LEFT JOIN (
        SELECT "item_ref", "location_id", SUM("on_hand")::int AS "on_hand"
        FROM "folie_shop"."stock_allocation"
        WHERE "on_hand" > 0
        GROUP BY "item_ref", "location_id"
      ) a ON a."item_ref" = v."item_ref"
      LEFT JOIN "folie_shop"."stock_location" l ON l."id" = a."location_id"
      WHERE ${filter}
      ORDER BY v."item_ref" COLLATE "C", a."location_id" COLLATE "C"`;
    return holdingsOf(rows);
  }
}

function holdingsOf(rows: readonly HoldingRow[]): readonly StockHolding[] {
  const bySku = new Map<string, { readonly row: HoldingRow; readonly held: HeldPieces[] }>();
  for (const row of rows) {
    const known = bySku.get(row.item_ref) ?? { row, held: [] };
    known.held.push(...heldOf(row));
    bySku.set(row.item_ref, known);
  }
  return [...bySku.values()].map(({ row, held }) => ({
    itemRef: row.item_ref,
    quantity: row.quantity,
    valueMillicents: row.value_millicents,
    lastAverageMillicents: row.last_average_millicents,
    held,
  }));
}

/** Rien pour un article sans pièce : la jointure rend alors une ligne vide. */
function heldOf(row: HoldingRow): readonly HeldPieces[] {
  const { location_id, location_name, location_kind, on_hand } = row;
  if (location_id === null || location_name === null || location_kind === null) {
    return [];
  }
  return [
    {
      locationId: location_id,
      locationName: location_name,
      locationKind: location_kind,
      pieces: on_hand ?? 0,
    },
  ];
}
