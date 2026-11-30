import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import { OrdersOnRoundReader } from "../channels/commerce/orders-on-round.reader.js";
import { ORDER_STOP, orderStopsOnly } from "./order-stop.js";

/**
 * « Lesquelles ont déjà été sur une tournée ? », une lecture pour tout le
 * lot : tout arrêt de commande compte, vivant, retiré ou clos.
 */
@Injectable()
export class PrismaOrdersOnRoundReader extends OrdersOnRoundReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async everOnRound(orderIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (orderIds.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.deliveryRoundStop.findMany({
      where: { orderId: { in: [...orderIds] }, ...ORDER_STOP },
      select: { orderId: true },
      distinct: ["orderId"],
    });
    return new Set(orderStopsOnly(rows).map((row) => row.orderId));
  }
}
