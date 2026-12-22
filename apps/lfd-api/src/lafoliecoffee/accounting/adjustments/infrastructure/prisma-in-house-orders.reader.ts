import { IN_HOUSE_OFFER_NATURE, vatSharesSchema } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { dayColumnOf } from "../../infrastructure/billable-order-criterion.js";
import type { FrozenVatShare } from "../../domain/ports/cycle-orders.reader.js";
import { InHouseOrdersReader, type InHouseOrder } from "../domain/ports/in-house-orders.reader.js";

/** `AAAA-MM-JJ`. */
const DAY_LENGTH = 10;

/** `@db.Date` : minuit UTC, dont la date ISO EST le jour de Paris. */
function dayOf(column: Date): string {
  return column.toISOString().slice(0, DAY_LENGTH);
}

/**
 * Validé et non casté : un JSON d'une autre forme ne devient pas une
 * ventilation, il rend `null`, et le relevé du restaurant le refuse.
 */
function vatSharesOf(value: Prisma.JsonValue | null): readonly FrozenVatShare[] | null {
  const parsed = vatSharesSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Une lecture pour toute la fenêtre. Le critère est la nature de l'offre
 * (`in_house`), jamais celui de l'assiette : une interne n'y entre pas. Le
 * jour de service est la date demandée (`requested_delivery_date`).
 */
@Injectable()
export class PrismaInHouseOrdersReader extends InHouseOrdersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async servedBetween(fromDay: string, toDay: string): Promise<readonly InHouseOrder[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        offerNature: IN_HOUSE_OFFER_NATURE,
        status: { not: "cancelled" },
        companyId: { not: null },
        requestedDeliveryDate: { gte: dayColumnOf(fromDay), lt: dayColumnOf(toDay) },
      },
      orderBy: [{ requestedDeliveryDate: "asc" }, { orderNumber: "asc" }],
      select: {
        id: true,
        orderNumber: true,
        companyId: true,
        billedCompanyId: true,
        requestedDeliveryDate: true,
        receivedOn: true,
        offeredTotalCents: true,
        offeredVatCents: true,
        offeredVatShares: true,
      },
    });
    return rows.flatMap((row) =>
      row.companyId === null || row.requestedDeliveryDate === null
        ? []
        : [
            {
              orderId: row.id,
              orderNumber: row.orderNumber,
              companyId: row.companyId,
              restaurantCompanyId: row.billedCompanyId ?? row.companyId,
              servedOn: dayOf(row.requestedDeliveryDate),
              receivedOn: row.receivedOn === null ? null : dayOf(row.receivedOn),
              offeredValueCents: row.offeredTotalCents,
              offeredVatCents: row.offeredVatCents,
              offeredVatShares: vatSharesOf(row.offeredVatShares),
            },
          ],
    );
  }
}
