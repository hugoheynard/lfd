import { IN_HOUSE_OFFER_NATURE } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { dayColumnOf } from "../../infrastructure/billable-order-criterion.js";
import { OfferedOrdersReader, type OfferedOrder } from "../domain/ports/offered-orders.reader.js";

/** `AAAA-MM-JJ`. */
const DAY_LENGTH = 10;

/**
 * Une lecture pour toute la fenêtre. Le critère est celui de l'offre (la
 * nature posée, autre qu'interne), jamais celui de l'assiette : une offerte
 * n'y entre pas.
 */
@Injectable()
export class PrismaOfferedOrdersReader extends OfferedOrdersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async handedOverBetween(fromDay: string, toDay: string): Promise<readonly OfferedOrder[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        AND: [{ offerNature: { not: null } }, { offerNature: { not: IN_HOUSE_OFFER_NATURE } }],
        status: { not: "cancelled" },
        companyId: { not: null },
        receivedOn: { gte: dayColumnOf(fromDay), lt: dayColumnOf(toDay) },
        company: { status: { not: "counter_opened" } },
      },
      orderBy: [{ receivedOn: "asc" }, { orderNumber: "asc" }],
      select: {
        id: true,
        orderNumber: true,
        companyId: true,
        billedCompanyId: true,
        createdAt: true,
        receivedOn: true,
        offeredTotalCents: true,
      },
    });
    return rows.flatMap((row) =>
      row.companyId === null || row.receivedOn === null
        ? []
        : [
            {
              orderId: row.id,
              orderNumber: row.orderNumber,
              companyId: row.companyId,
              billedCompanyId: row.billedCompanyId,
              placedAt: row.createdAt,
              // `@db.Date` : minuit UTC, dont la date ISO EST le jour de Paris.
              receivedOn: row.receivedOn.toISOString().slice(0, DAY_LENGTH),
              offeredValueCents: row.offeredTotalCents,
            },
          ],
    );
  }
}
