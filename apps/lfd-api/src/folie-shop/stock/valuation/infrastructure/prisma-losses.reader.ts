import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { StockAmount } from "../../channels/stock-valuation.reader.js";
import { LossesReader, type DatedLoss } from "../domain/ports/losses.reader.js";
import type { Page } from "../domain/page.js";
import type { ValuationPeriod } from "../domain/valuation-period.js";

/** Les mêmes mouvements que la rubrique « pertes » (`movement-nature.ts`). */
@Injectable()
export class PrismaLossesReader extends LossesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async totalOver(period: ValuationPeriod): Promise<StockAmount & { readonly count: number }> {
    const { _count, _sum } = await this.prisma.folieShopStockMovement.aggregate({
      where: lossesOver(period),
      _count: true,
      _sum: { delta: true, valueMillicents: true },
    });
    return { count: _count, pieces: _sum.delta ?? 0, valueMillicents: _sum.valueMillicents ?? 0n };
  }

  async listOver(period: ValuationPeriod, page: Page): Promise<readonly DatedLoss[]> {
    const rows = await this.prisma.folieShopStockMovement.findMany({
      where: lossesOver(period),
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
      skip: page.offset,
      take: page.limit,
    });
    const locations = await this.prisma.folieShopStockLocation.findMany({
      where: { id: { in: [...new Set(rows.map((row) => row.locationId))] } },
      select: { id: true, name: true },
    });
    const names = new Map(locations.map(({ id, name }) => [id, name]));
    return rows.map((row) => ({
      id: row.id,
      occurredAt: row.occurredAt,
      sku: row.itemRef,
      pieces: row.delta,
      valueMillicents: row.valueMillicents,
      locationId: row.locationId,
      locationName: names.get(row.locationId) ?? row.locationId,
      reason: row.reason === "write_off" ? "write_off" : "count_adjust",
      source: { type: row.sourceType, id: row.sourceId },
    }));
  }
}

function lossesOver({ start, end }: ValuationPeriod): Prisma.FolieShopStockMovementWhereInput {
  return {
    occurredAt: { gte: start, lt: end },
    reason: { in: ["write_off", "count_adjust"] },
    delta: { lt: 0 },
  };
}
