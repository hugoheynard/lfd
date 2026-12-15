import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { StockValue } from "../domain/entities/stock-value.js";
import { StockValueReader } from "../domain/ports/stock-value.reader.js";

@Injectable()
export class PrismaStockValueReader extends StockValueReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async valuesOf(itemRefs: readonly string[]): Promise<ReadonlyMap<string, StockValue>> {
    const rows = await this.prisma.folieShopStockValue.findMany({
      where: { itemRef: { in: [...itemRefs] } },
    });
    const known = new Map(rows.map((row) => [row.itemRef, StockValue.rehydrate(row)]));
    return new Map(itemRefs.map((ref) => [ref, known.get(ref) ?? StockValue.empty(ref)]));
  }
}
