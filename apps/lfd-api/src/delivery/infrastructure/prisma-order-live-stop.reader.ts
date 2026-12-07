import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import { Clock } from "../../platform/time/clock.js";
import {
  OrderLiveStopReader,
  type OrderLiveStop,
} from "../channels/commerce/order-live-stop.reader.js";
import { observedRoundDispositionOf } from "../domain/services/observed-round-disposition.js";
import { LIVE_STOP } from "./delivery-round.writes.js";
import { ORDER_STOP } from "./order-stop.js";

/**
 * L'arrêt vivant d'une commande et sa tournée, une lecture — le critère de
 * `liveHolderOf` (`LIVE_STOP`), qui tient I3 : une commande dans au plus une
 * tournée vivante.
 */
@Injectable()
export class PrismaOrderLiveStopReader extends OrderLiveStopReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async liveStopOf(orderId: string): Promise<OrderLiveStop | null> {
    const stop = await this.prisma.deliveryRoundStop.findFirst({
      where: { orderId, ...ORDER_STOP, ...LIVE_STOP },
      select: {
        round: {
          select: { vehicleName: true, serviceDay: true, passage: true, departedAt: true },
        },
      },
    });
    if (stop === null) {
      return null;
    }
    const { vehicleName, serviceDay, passage, departedAt } = stop.round;
    const departed = departedAt !== null;
    const today = instantToLocal(this.clock.now()).day;
    const disposition = observedRoundDispositionOf(departed, serviceDay, today);
    return {
      vehicleName,
      serviceDay,
      passage,
      departed,
      settledByObservation: disposition !== "leave",
    };
  }
}
