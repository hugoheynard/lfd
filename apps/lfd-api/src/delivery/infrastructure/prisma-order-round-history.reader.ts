import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import { OrderRoundHistoryReader } from "../channels/handover/order-round-history.reader.js";
import { ORDER_STOP } from "./order-stop.js";

/**
 * « Déjà sur une tournée ? », une lecture : tout arrêt de commande compte,
 * vivant, retiré ou clos — une commande qui a été sur une tournée garde le
 * jour de cette tournée.
 */
@Injectable()
export class PrismaOrderRoundHistoryReader extends OrderRoundHistoryReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async everOnRound(orderId: string): Promise<boolean> {
    const stop = await this.prisma.deliveryRoundStop.findFirst({
      where: { orderId, ...ORDER_STOP },
      select: { id: true },
    });
    return stop !== null;
  }
}
