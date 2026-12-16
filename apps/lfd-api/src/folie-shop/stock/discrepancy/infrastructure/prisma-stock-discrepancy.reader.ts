import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  StockDiscrepancyReader,
  type OpenDiscrepancy,
} from "../domain/ports/stock-discrepancy.reader.js";

@Injectable()
export class PrismaStockDiscrepancyReader extends StockDiscrepancyReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async open(): Promise<readonly OpenDiscrepancy[]> {
    const rows = await this.prisma.folieShopStockDiscrepancy.findMany({
      where: { closedAt: null },
      include: {
        location: { select: { name: true } },
        origins: { include: { shopSales: { select: { soldOn: true } } }, orderBy: { at: "asc" } },
      },
      orderBy: [{ location: { name: "asc" } }, { itemRef: "asc" }],
    });
    return rows.map((row) => ({
      id: row.id,
      locationId: row.locationId,
      locationName: row.location.name,
      sku: row.itemRef,
      pieces: row.origins.reduce((sum, origin) => sum + origin.pieces, 0),
      openedAt: row.openedAt,
      origins: row.origins.map(({ shopSalesId, pieces, shopSales }) => ({
        shopSalesId,
        soldOn: shopSales.soldOn.toISOString().slice(0, 10),
        pieces,
      })),
    }));
  }
}
