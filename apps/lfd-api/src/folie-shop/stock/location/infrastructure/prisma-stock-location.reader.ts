import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { StockStatus } from "../domain/entities/stock-location.js";
import {
  StockLocationReader,
  type StockLocationView,
} from "../domain/ports/stock-location.reader.js";
import { toView } from "./stock-location.mapper.js";

/** Adaptateur Prisma du port de lecture des emplacements ; le statut est dans le `where`. */
@Injectable()
export class PrismaStockLocationReader extends StockLocationReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(status: StockStatus): Promise<readonly StockLocationView[]> {
    const rows = await this.prisma.folieShopStockLocation.findMany({
      where: { status },
      include: { bins: true },
      orderBy: [{ kind: "asc" }, { name: "asc" }],
    });
    return rows.map(toView);
  }

  async one(id: string): Promise<StockLocationView | null> {
    const row = await this.prisma.folieShopStockLocation.findUnique({
      where: { id },
      include: { bins: true },
    });
    return row === null ? null : toView(row);
  }
}
