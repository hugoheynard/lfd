import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  ActiveWarehousesReader,
  type ActiveWarehouse,
} from "../../channels/active-warehouses.reader.js";

/** Le lot en une requête ; le type et le statut sont dans le `where`. */
@Injectable()
export class PrismaActiveWarehousesReader extends ActiveWarehousesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async namesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieShopStockLocation.findMany({
      where: { id: { in: [...ids] }, kind: "warehouse", status: "active" },
      select: { id: true, name: true },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  all(): Promise<readonly ActiveWarehouse[]> {
    return this.prisma.folieShopStockLocation.findMany({
      where: { kind: "warehouse", status: "active" },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
  }
}
