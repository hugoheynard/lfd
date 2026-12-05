import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { OrderBillableAmountsReader } from "../domain/ports/order-billable-amounts.reader.js";
import { billableAmountOf } from "../domain/services/billable-amount.js";

/** Une lecture de `orders` ; dans la transaction de l'appelant (`PrismaService`, transactionnel). */
@Injectable()
export class PrismaOrderBillableAmountsReader extends OrderBillableAmountsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async amountsOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    if (orderIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] } },
      select: { id: true, totalCents: true, billableTotalCents: true },
    });
    return new Map(rows.map((row) => [row.id, billableAmountOf(row)]));
  }
}
