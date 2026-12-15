import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { StockValueChecks, type ValueDiscrepancy } from "../domain/ports/stock-value-checks.js";

interface ValueDiscrepancyRow {
  readonly item_ref: string;
  readonly expected_quantity: bigint;
  readonly recorded_quantity: bigint;
  readonly expected_value: bigint;
  readonly recorded_value: bigint;
}

/**
 * Adaptateur SQL de la vérification de la valeur : par article, la somme des
 * quantités et des valeurs du registre, confrontée à `stock_value`. Seuls les
 * écarts remontent ; rien n'est écrit.
 */
@Injectable()
export class PrismaStockValueChecks extends StockValueChecks {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async discrepancies(): Promise<readonly ValueDiscrepancy[]> {
    const rows = await this.prisma.$queryRaw<ValueDiscrepancyRow[]>`
      SELECT "item_ref",
             COALESCE(m."quantity", 0)::bigint AS "expected_quantity",
             COALESCE(v."quantity", 0)::bigint AS "recorded_quantity",
             COALESCE(m."value", 0)::bigint AS "expected_value",
             COALESCE(v."value_millicents", 0)::bigint AS "recorded_value"
      FROM (
        SELECT "item_ref", SUM("delta") AS "quantity", SUM("value_millicents") AS "value"
        FROM "folie_shop"."stock_movement"
        GROUP BY "item_ref"
      ) m
      FULL OUTER JOIN "folie_shop"."stock_value" v USING ("item_ref")
      WHERE COALESCE(m."quantity", 0) <> COALESCE(v."quantity", 0)
         OR COALESCE(m."value", 0) <> COALESCE(v."value_millicents", 0)
      ORDER BY "item_ref"`;
    return rows.map((row) => ({
      itemRef: row.item_ref,
      expectedQuantity: Number(row.expected_quantity),
      recordedQuantity: Number(row.recorded_quantity),
      expectedValueMillicents: row.expected_value,
      recordedValueMillicents: row.recorded_value,
    }));
  }
}
