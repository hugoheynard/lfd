import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { StockMovementReason } from "../../ledger/domain/movement-reasons.js";
import {
  LedgerSumsReader,
  type LedgerBalance,
  type LedgerPeriodSums,
} from "../domain/ports/ledger-sums.reader.js";
import type { ValuationPeriod } from "../domain/valuation-period.js";

interface BalanceRow {
  readonly item_ref: string;
  readonly pieces: bigint;
  readonly value: bigint;
}

interface SumRow extends BalanceRow {
  /** `null` : avant la période. */
  readonly reason: StockMovementReason | null;
  readonly entering: boolean;
}

/** Une requête par lecture : l'ouverture et les mouvements sortent du même instantané. */
@Injectable()
export class PrismaLedgerSumsReader extends LedgerSumsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async balancesBefore(end: Date): Promise<readonly LedgerBalance[]> {
    const rows = await this.prisma.$queryRaw<BalanceRow[]>`
      SELECT "item_ref", SUM("delta")::bigint AS "pieces", SUM("value_millicents")::bigint AS "value"
      FROM "folie_shop"."stock_movement"
      WHERE "occurred_at" < ${end}
      GROUP BY "item_ref"
      HAVING SUM("delta") <> 0 OR SUM("value_millicents") <> 0
      ORDER BY "item_ref" COLLATE "C"`;
    return rows.map(balanceOf);
  }

  async sumsOver({ start, end }: ValuationPeriod): Promise<LedgerPeriodSums> {
    const rows = await this.prisma.$queryRaw<SumRow[]>`
      SELECT "item_ref", "reason", "entering",
             SUM("delta")::bigint AS "pieces", SUM("value_millicents")::bigint AS "value"
      FROM (
        SELECT "item_ref", "delta", "value_millicents",
               CASE WHEN "occurred_at" >= ${start} THEN "reason"::text END AS "reason",
               "occurred_at" >= ${start} AND "delta" > 0 AS "entering"
        FROM "folie_shop"."stock_movement"
        WHERE "occurred_at" < ${end}
      ) m
      GROUP BY "item_ref", "reason", "entering"
      ORDER BY "item_ref" COLLATE "C", "reason", "entering"`;
    return {
      opening: rows
        .filter(({ reason }) => reason === null)
        .map(balanceOf)
        .filter(({ pieces, valueMillicents }) => pieces !== 0 || valueMillicents !== 0n),
      movements: rows.flatMap(({ reason, entering, ...row }) =>
        reason === null ? [] : [{ ...balanceOf(row), reason, entering }],
      ),
    };
  }
}

function balanceOf(row: BalanceRow): LedgerBalance {
  return { sku: row.item_ref, pieces: Number(row.pieces), valueMillicents: row.value };
}
