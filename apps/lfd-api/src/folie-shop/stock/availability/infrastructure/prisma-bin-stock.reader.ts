import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import {
  BinStockReader,
  type BinStock,
  type BinStockFilter,
} from "../domain/ports/bin-stock.reader.js";

/** Deux requêtes, quel que soit le filtre : les lignes d'adresse, puis leurs codes. */
@Injectable()
export class PrismaBinStockReader extends BinStockReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async placed({ locationIds, skus }: BinStockFilter): Promise<readonly BinStock[]> {
    const levels = await this.prisma.folieShopStockLevel.findMany({
      where: {
        onHand: { gt: 0 },
        ...(locationIds === undefined ? {} : { locationId: { in: [...locationIds] } }),
        ...(skus === undefined ? {} : { itemRef: { in: [...skus] } }),
      },
    });
    const bins = await this.prisma.folieShopStockBin.findMany({
      where: { id: { in: [...new Set(levels.map((level) => level.binId))] } },
      select: { id: true, code: true },
    });
    const codes = new Map(bins.map((bin) => [bin.id, bin.code]));
    return levels
      .map((level) => ({
        sku: level.itemRef,
        locationId: level.locationId,
        binId: level.binId,
        binCode: codes.get(level.binId) ?? level.binId,
        quantity: level.onHand,
      }))
      .sort((a, b) => compareCodes(a.binCode, b.binCode) || compareCodes(a.sku, b.sku));
  }
}
