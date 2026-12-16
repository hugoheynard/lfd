import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { RECEIPT_SOURCE_TYPE } from "../../receipt/domain/services/receipt-posting.js";
import {
  CostVariancesReader,
  type CostVarianceSum,
  type DatedCostVariance,
} from "../domain/ports/cost-variances.reader.js";
import type { Page } from "../domain/page.js";
import type { ValuationPeriod } from "../domain/valuation-period.js";

interface VarianceRow {
  readonly id: string;
  readonly occurred_at: Date;
  readonly item_ref: string | null;
  readonly amount: bigint;
  readonly source_type: string;
  readonly source_id: string;
}

interface SumRow {
  readonly item_ref: string | null;
  readonly source_type: string;
  readonly count: number;
  readonly amount: bigint;
}

@Injectable()
export class PrismaCostVariancesReader extends CostVariancesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async sumsOver(period: ValuationPeriod): Promise<readonly CostVarianceSum[]> {
    const rows = await this.prisma.$queryRaw<SumRow[]>`
      SELECT "item_ref", "source_type", COUNT(*)::int AS "count", SUM("amount")::bigint AS "amount"
      FROM (${variancesOver(period)}) v
      GROUP BY "item_ref", "source_type"
      ORDER BY "item_ref" COLLATE "C" NULLS LAST, "source_type"`;
    return rows.map((row) => ({
      sku: row.item_ref,
      sourceType: row.source_type,
      count: row.count,
      amountMillicents: row.amount,
    }));
  }

  async listOver(period: ValuationPeriod, page: Page): Promise<readonly DatedCostVariance[]> {
    const rows = await this.prisma.$queryRaw<VarianceRow[]>`
      SELECT * FROM (${variancesOver(period)}) v
      ORDER BY "occurred_at", "id"
      LIMIT ${page.limit} OFFSET ${page.offset}`;
    return rows.map((row) => ({
      id: row.id,
      occurredAt: row.occurred_at,
      sku: row.item_ref,
      amountMillicents: row.amount,
      source: { type: row.source_type, id: row.source_id },
    }));
  }
}

/** Les écarts écrits, et le montant que chaque réception validée garde sans article. */
function variancesOver({ start, end }: ValuationPeriod): Prisma.Sql {
  return Prisma.sql`
    SELECT "id", "occurred_at", "item_ref", "amount_millicents" AS "amount", "source_type", "source_id"
    FROM "folie_shop"."stock_cost_variance"
    WHERE "occurred_at" >= ${start} AND "occurred_at" < ${end}
    UNION ALL
    SELECT "id", "validated_at", NULL::text, "unallocated_millicents", ${RECEIPT_SOURCE_TYPE}::text, "id"
    FROM "folie_shop"."stock_receipt"
    WHERE "validated_at" >= ${start} AND "validated_at" < ${end} AND "unallocated_millicents" <> 0`;
}
