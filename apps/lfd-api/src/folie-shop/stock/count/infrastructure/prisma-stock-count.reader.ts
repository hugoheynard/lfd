import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CountStatus } from "../domain/entities/count-state.js";
import {
  StockCountReader,
  type CountDetail,
  type CountRecord,
} from "../domain/ports/stock-count.reader.js";
import { COUNT_PARTS, toSnapshot } from "./stock-count.mapper.js";

const LOCATION = { location: { select: { id: true, name: true, kind: true } } } as const;

/** Adaptateur Prisma de la lecture des inventaires : aucune valeur n'en sort. */
@Injectable()
export class PrismaStockCountReader extends StockCountReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(statuses: readonly CountStatus[], limit: number): Promise<readonly CountRecord[]> {
    const rows = await this.prisma.folieShopStockCount.findMany({
      where: { status: { in: [...statuses] } },
      include: { ...LOCATION, lines: { select: { counted: true } } },
      orderBy: [{ openedAt: "desc" }, { id: "desc" }],
      take: limit,
    });
    return rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      location: row.location,
      scope: row.scope,
      status: row.status,
      lines: row.lines.length,
      countedLines: row.lines.filter((line) => line.counted !== null).length,
      openedAt: row.openedAt,
      finishedAt: row.finishedAt,
      validatedAt: row.validatedAt,
    }));
  }

  async one(id: string): Promise<CountDetail | null> {
    const row = await this.prisma.folieShopStockCount.findUnique({
      where: { id },
      include: { ...LOCATION, ...COUNT_PARTS },
    });
    return row === null ? null : { state: toSnapshot(row), location: row.location };
  }

  async pendingApproval(): Promise<readonly CountDetail[]> {
    const rows = await this.prisma.folieShopStockCount.findMany({
      where: { status: "pending_approval" },
      include: { ...LOCATION, ...COUNT_PARTS },
      orderBy: { finishedAt: "asc" },
    });
    return rows.map((row) => ({ state: toSnapshot(row), location: row.location }));
  }
}
