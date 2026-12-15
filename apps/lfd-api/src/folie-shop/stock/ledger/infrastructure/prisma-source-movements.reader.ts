import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  SourceMovementsReader,
  type SourceMovement,
} from "../domain/ports/source-movements.reader.js";
import type { StockPostingSource } from "../domain/stock-posting-line.js";

@Injectable()
export class PrismaSourceMovementsReader extends SourceMovementsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  of(source: StockPostingSource): Promise<readonly SourceMovement[]> {
    return this.prisma.folieShopStockMovement.findMany({
      where: { sourceType: source.type, sourceId: source.id },
      select: {
        locationId: true,
        binId: true,
        itemRef: true,
        reason: true,
        delta: true,
        valueMillicents: true,
      },
      orderBy: [{ itemRef: "asc" }, { id: "asc" }],
    });
  }
}
