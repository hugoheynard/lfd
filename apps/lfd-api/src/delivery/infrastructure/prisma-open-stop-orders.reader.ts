import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import { Clock } from "../../platform/time/clock.js";
import { OpenStopOrdersReader } from "../channels/commerce/open-stop-orders.reader.js";
import { openStopWhere } from "./open-stop-criterion.js";
import { orderStopsOnly } from "./order-stop.js";

/**
 * **Adaptateur Prisma des commandes à l'arrêt ouvert** — l'arrêt et sa
 * tournée seuls, sous le critère de la liste des arrêts ouverts
 * (`openStopWhere`), au jour de Paris de l'horloge de la requête : le même
 * que celui que la liste reçoit de son appelant. Les identifiants seuls, sans
 * doublon : aucune commande n'est chargée.
 */
@Injectable()
export class PrismaOpenStopOrdersReader extends OpenStopOrdersReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async orderIdsServedBetween(from: string, to: string): Promise<readonly string[]> {
    const today = instantToLocal(this.clock.now()).day;
    const rows = await this.prisma.deliveryRoundStop.findMany({
      where: { AND: [openStopWhere(today), { serviceDay: { gte: from, lt: to } }] },
      select: { orderId: true },
      distinct: ["orderId"],
    });
    return orderStopsOnly(rows).map((row) => row.orderId);
  }
}
