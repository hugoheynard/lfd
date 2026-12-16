import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { StockDoubt } from "../domain/entities/stock-doubt.js";
import { StockDoubtRepository } from "../domain/ports/stock-doubt.repository.js";

@Injectable()
export class PrismaStockDoubtRepository extends StockDoubtRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async openAt(locationId: string, skus?: readonly string[]): Promise<readonly StockDoubt[]> {
    const rows = await this.prisma.folieShopStockDoubt.findMany({
      where: {
        locationId,
        settledAt: null,
        ...(skus === undefined ? {} : { itemRef: { in: [...skus] } }),
      },
      orderBy: { itemRef: "asc" },
    });
    return rows.map(({ itemRef, ...row }) => StockDoubt.rehydrate({ ...row, sku: itemRef }));
  }

  async save(doubt: StockDoubt): Promise<void> {
    const { id, locationId, sku, raisedAt, ...changing } = doubt.toPersistence();
    await this.prisma.folieShopStockDoubt.upsert({
      where: { id },
      create: { id, locationId, itemRef: sku, raisedAt, ...changing },
      update: changing,
    });
  }
}
