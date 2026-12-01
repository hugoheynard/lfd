import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { OrderExternalNumbersReader } from "../domain/ports/order-external-numbers.reader.js";

/**
 * La colonne `orders.external_order_number`, relue sous le verrou de
 * l'émission (X12) — après `OrderRowsLock.lockAll`, dans sa transaction.
 */
@Injectable()
export class PrismaOrderExternalNumbersReader extends OrderExternalNumbersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async externalNumbersOf(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, string | null>> {
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] } },
      select: { id: true, externalOrderNumber: true },
    });
    return new Map(rows.map((row) => [row.id, row.externalOrderNumber]));
  }
}
