import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { StockItem } from "../domain/entities/stock-item.js";
import { StockItems } from "../domain/ports/stock-items.js";

/** Adaptateur Prisma des articles du stock. */
@Injectable()
export class PrismaStockItems extends StockItems {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async loadMany(itemRefs: readonly string[]): Promise<ReadonlyMap<string, StockItem>> {
    const rows = await this.prisma.folieShopStockItem.findMany({
      where: { itemRef: { in: [...itemRefs] } },
    });
    return new Map(rows.map((row) => [row.itemRef, StockItem.rehydrate(row)]));
  }

  async add(items: readonly StockItem[]): Promise<void> {
    if (items.length === 0) {
      return;
    }
    await this.prisma.folieShopStockItem.createMany({
      data: items.map((item) => item.toPersistence()),
    });
  }
}
