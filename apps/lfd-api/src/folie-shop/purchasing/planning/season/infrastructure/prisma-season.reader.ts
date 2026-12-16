import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { dateColumnOf } from "../../../purchase-order/infrastructure/purchase-order.mapper.js";
import type { SeasonSnapshot, SeasonStatus } from "../domain/entities/season.js";
import { SeasonReader, type SeasonSummary } from "../domain/ports/season.reader.js";
import { headOf, toSnapshot } from "./season.mapper.js";

@Injectable()
export class PrismaSeasonReader extends SeasonReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(status: SeasonStatus): Promise<readonly SeasonSummary[]> {
    const rows = await this.prisma.folieShopSeason.findMany({
      where: { status },
      include: { _count: { select: { products: true } } },
      orderBy: [{ salesFrom: "desc" }, { code: "asc" }],
    });
    return rows.map((row) => ({ ...headOf(row), productCount: row._count.products }));
  }

  async one(id: string): Promise<SeasonSnapshot | null> {
    const row = await this.prisma.folieShopSeason.findUnique({
      where: { id },
      include: { products: true },
    });
    return row === null ? null : toSnapshot(row);
  }

  async lastFinished(before: string, limit: number): Promise<readonly SeasonSnapshot[]> {
    const rows = await this.prisma.folieShopSeason.findMany({
      where: { salesTo: { lt: dateColumnOf(before) } },
      include: { products: true },
      orderBy: [{ salesTo: "desc" }, { code: "asc" }],
      take: limit,
    });
    return rows.map(toSnapshot);
  }

  async seasonalProductIds(): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.folieShopSeasonProduct.findMany({
      where: { season: { status: "active" } },
      select: { productId: true, carryOver: true },
    });
    const carriedOver = new Set(
      rows.filter(({ carryOver }) => carryOver).map(({ productId }) => productId),
    );
    return new Set(
      rows.map(({ productId }) => productId).filter((productId) => !carriedOver.has(productId)),
    );
  }
}
