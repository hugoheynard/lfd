import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SourceVariancesReader } from "../domain/ports/source-variances.reader.js";
import type { CostVariance, StockPostingSource } from "../domain/stock-posting-line.js";

@Injectable()
export class PrismaSourceVariancesReader extends SourceVariancesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  of(source: StockPostingSource): Promise<readonly Omit<CostVariance, "id">[]> {
    return this.prisma.folieShopStockCostVariance.findMany({
      where: { sourceType: source.type, sourceId: source.id },
      select: { itemRef: true, amountMillicents: true },
      orderBy: { id: "asc" },
    });
  }
}
