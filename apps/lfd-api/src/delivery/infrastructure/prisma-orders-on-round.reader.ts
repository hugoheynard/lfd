import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import { OrdersOnRoundReader } from "../channels/commerce/orders-on-round.reader.js";
import { ON_DEPARTED_ROUND, ORDER_STOP, orderStopsOnly } from "./order-stop.js";

/**
 * « Lesquelles ont été sur une tournée partie ? », une lecture pour tout le
 * lot : tout arrêt de commande d'une tournée partie compte, vivant, retiré ou
 * clos. Le filtre est celui de `PrismaOrderRoundHistoryReader`.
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
      where: { orderId: { in: [...orderIds] }, ...ORDER_STOP, ...ON_DEPARTED_ROUND },
      select: { orderId: true },
      distinct: ["orderId"],
    });
    return new Set(orderStopsOnly(rows).map((row) => row.orderId));
  }
}
