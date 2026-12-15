import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { DueStockReservations } from "../domain/ports/due-stock-reservations.js";

/** Les réservations `live` échues, les plus anciennes échéances d'abord (index `state, expires_at`). */
@Injectable()
export class PrismaDueStockReservations extends DueStockReservations {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(now: Date, limit: number): Promise<readonly string[]> {
    const rows = await this.prisma.folieShopStockReservation.findMany({
      where: { state: "live", expiresAt: { lte: now } },
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
      take: limit,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }
}
