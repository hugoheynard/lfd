import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { DayOrderMixReader, type DayOrderMixEntry } from "../domain/ports/day-order-mix.reader.js";
import { pickupLabelOf, siteIdOf } from "./pickup-site.parse.js";
import { planWhere } from "./plan-filter.js";

/**
 * Les commandes d'un jour de service, sous le `where` PARTAGÉ du plan
 * (`planWhere`) : le même que le prévisionnel du fournil, donc le même total
 * que le « demain » du tableau de bord. Une seule lecture, trois colonnes.
 */
@Injectable()
export class PrismaDayOrderMixReader extends DayOrderMixReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async entriesFor(day: string): Promise<readonly DayOrderMixEntry[]> {
    const rows = await this.prisma.order.findMany({
      where: { requestedDeliveryDate: new Date(`${day}T00:00:00.000Z`), ...planWhere() },
      select: { fulfillmentMethod: true, pickupAddress: true, clientele: true },
    });
    return rows.map((row) => ({
      method: row.fulfillmentMethod,
      siteId: row.fulfillmentMethod === "pickup" ? siteIdOf(row.pickupAddress) : null,
      pickupLabel: row.fulfillmentMethod === "pickup" ? pickupLabelOf(row.pickupAddress) : null,
      clientele: row.clientele,
    }));
  }
}
