import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { OrderFrozenAdjustmentsReader } from "../domain/ports/order-frozen-adjustments.reader.js";
import type { FrozenOrderAdjustments } from "../domain/ports/shortfall-decision.reader.js";
import { FROZEN_ADJUSTMENT_SELECT, frozenAdjustmentsOf } from "./order-money-columns.js";

/** Les règles figées, par `FROZEN_ADJUSTMENT_SELECT` — la lecture de la décision de départ — et le client routé. */
@Injectable()
export class PrismaOrderFrozenAdjustmentsReader extends OrderFrozenAdjustmentsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async adjustmentsFor(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, FrozenOrderAdjustments>> {
    if (orderIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] } },
      select: { id: true, ...FROZEN_ADJUSTMENT_SELECT },
    });
    return new Map(rows.map((row) => [row.id, frozenAdjustmentsOf(row.id, row)]));
  }
}
