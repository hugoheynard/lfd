import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import { OrderStopLocator, type LocatedOrderStop } from "../domain/ports/order-stop.locator.js";
import { LIVE_STOP } from "./delivery-round.writes.js";
import { ORDER_STOP } from "./order-stop.js";

/**
 * L'arrêt vivant d'une commande, lu sur `delivery_round_stop` — sans verrou :
 * l'appelant verrouille ensuite la tournée, puis relit l'arrêt dans l'agrégat.
 */
@Injectable()
export class PrismaOrderStopLocator extends OrderStopLocator {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async liveStopOf(orderId: string): Promise<LocatedOrderStop | null> {
    const row = await this.prisma.deliveryRoundStop.findFirst({
      where: { orderId, ...ORDER_STOP, ...LIVE_STOP },
      select: { id: true, roundId: true },
    });
    return row === null ? null : { stopId: row.id, roundId: row.roundId };
  }
}
