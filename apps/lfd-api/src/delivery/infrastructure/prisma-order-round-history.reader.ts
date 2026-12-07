import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import { OrderRoundHistoryReader } from "../channels/handover/order-round-history.reader.js";
import { ON_DEPARTED_ROUND, ORDER_STOP } from "./order-stop.js";

/**
 * « Sur une tournée partie ? », une lecture : tout arrêt de commande d'une
 * tournée partie compte, vivant, retiré ou clos — une commande qui en est
 * sortie garde le jour de cette tournée. Le filtre est celui de
 * `PrismaOrdersOnRoundReader`.
 */
@Injectable()
export class PrismaOrderRoundHistoryReader extends OrderRoundHistoryReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async everOnRound(orderId: string): Promise<boolean> {
    const stop = await this.prisma.deliveryRoundStop.findFirst({
      where: { orderId, ...ORDER_STOP, ...ON_DEPARTED_ROUND },
      select: { id: true },
    });
    return stop !== null;
  }
}
