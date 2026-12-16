import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { StockTotalsReader } from "../domain/stock-totals.reader.js";

@Injectable()
export class PrismaStockTotalsReader extends StockTotalsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async totals(): Promise<ReadonlyMap<string, number>> {
    const rows = await this.prisma.folieShopStockAllocation.groupBy({
      by: ["itemRef"],
      where: { onHand: { gt: 0 } },
      _sum: { onHand: true },
      orderBy: { itemRef: "asc" },
    });
    return new Map(rows.map((row) => [row.itemRef, row._sum.onHand ?? 0]));
  }
}
