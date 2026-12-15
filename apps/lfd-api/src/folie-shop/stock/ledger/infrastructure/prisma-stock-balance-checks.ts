import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  StockBalanceChecks,
  type QuantityDiscrepancy,
  type StockBalanceReport,
} from "../domain/ports/stock-balance-checks.js";

interface DiscrepancyRow {
  readonly location_id: string;
  readonly bin_id: string | null;
  readonly item_ref: string;
  readonly lot_ref: string;
  readonly expected: bigint;
  readonly recorded: bigint;
}

/**
 * Adaptateur SQL de la vérification des soldes : chaque solde recalculé du
 * registre (ou de ses lignes d'adresse), confronté à la ligne qui le porte
 * par une jointure complète — une ligne qui manque d'un côté compte pour
 * zéro. Seuls les écarts remontent ; rien n'est écrit.
 */
@Injectable()
export class PrismaStockBalanceChecks extends StockBalanceChecks {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async discrepancies(): Promise<StockBalanceReport> {
    return {
      levels: (await this.levels()).map(toDiscrepancy),
      allocations: (await this.allocations()).map(toDiscrepancy),
      allocationsAgainstLevels: (await this.allocationsAgainstLevels()).map(toDiscrepancy),
    };
  }

  private levels(): Promise<DiscrepancyRow[]> {
    return this.prisma.$queryRaw<DiscrepancyRow[]>`
      SELECT "location_id", "bin_id", "item_ref", "lot_ref",
             COALESCE(m."total", 0)::bigint AS "expected",
             COALESCE(l."on_hand", 0)::bigint AS "recorded"
      FROM (
        SELECT "location_id", "bin_id", "item_ref", "lot_ref", SUM("delta") AS "total"
        FROM "folie_shop"."stock_movement"
        GROUP BY "location_id", "bin_id", "item_ref", "lot_ref"
      ) m
      FULL OUTER JOIN "folie_shop"."stock_level" l
        USING ("location_id", "bin_id", "item_ref", "lot_ref")
      WHERE COALESCE(m."total", 0) <> COALESCE(l."on_hand", 0)
      ORDER BY "item_ref", "lot_ref", "location_id", "bin_id"`;
  }

  private allocations(): Promise<DiscrepancyRow[]> {
    return this.prisma.$queryRaw<DiscrepancyRow[]>`
      SELECT "location_id", NULL AS "bin_id", "item_ref", "lot_ref",
             COALESCE(m."total", 0)::bigint AS "expected",
             COALESCE(a."on_hand", 0)::bigint AS "recorded"
      FROM (
        SELECT "location_id", "item_ref", "lot_ref", SUM("delta") AS "total"
        FROM "folie_shop"."stock_movement"
        GROUP BY "location_id", "item_ref", "lot_ref"
      ) m
      FULL OUTER JOIN "folie_shop"."stock_allocation" a
        USING ("location_id", "item_ref", "lot_ref")
      WHERE COALESCE(m."total", 0) <> COALESCE(a."on_hand", 0)
      ORDER BY "item_ref", "lot_ref", "location_id"`;
  }

  private allocationsAgainstLevels(): Promise<DiscrepancyRow[]> {
    return this.prisma.$queryRaw<DiscrepancyRow[]>`
      SELECT "location_id", NULL AS "bin_id", "item_ref", "lot_ref",
             COALESCE(l."total", 0)::bigint AS "expected",
             COALESCE(a."on_hand", 0)::bigint AS "recorded"
      FROM (
        SELECT "location_id", "item_ref", "lot_ref", SUM("on_hand") AS "total"
        FROM "folie_shop"."stock_level"
        GROUP BY "location_id", "item_ref", "lot_ref"
      ) l
      FULL OUTER JOIN "folie_shop"."stock_allocation" a
        USING ("location_id", "item_ref", "lot_ref")
      WHERE COALESCE(l."total", 0) <> COALESCE(a."on_hand", 0)
      ORDER BY "item_ref", "lot_ref", "location_id"`;
  }
}

function toDiscrepancy(row: DiscrepancyRow): QuantityDiscrepancy {
  return {
    locationId: row.location_id,
    binId: row.bin_id,
    itemRef: row.item_ref,
    lotRef: row.lot_ref,
    expected: Number(row.expected),
    recorded: Number(row.recorded),
  };
}
