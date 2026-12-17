import { Injectable } from "@nestjs/common";

import { FulfillmentMethod, type Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  REVENUE_ORDER_STATUSES,
  REVENUE_PAYMENT_STATUSES,
} from "../../growth/domain/revenue-scope.js";
import { revenueWhere } from "../../growth/infrastructure/revenue.where.js";
import {
  CompanyOrderActivityReader,
  type CompanyOrderActivity,
} from "../domain/ports/company-order-activity.reader.js";

/**
 * Les mêmes statuts et règlements que le chiffre d'affaires, offertes
 * comprises : nos restaurants ne passent que des commandes offertes, et les
 * montrer à zéro commande serait faux.
 */
const COUNTED = {
  companyId: { not: null },
  status: { in: [...REVENUE_ORDER_STATUSES] },
  paymentStatus: { in: [...REVENUE_PAYMENT_STATUSES] },
} satisfies Prisma.OrderWhereInput;

/** Trois regroupements demandés à Postgres : aucune commande ne traverse le réseau. */
@Injectable()
export class PrismaCompanyOrderActivityReader extends CompanyOrderActivityReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<readonly CompanyOrderActivity[]> {
    const [byMethod, byStaff, revenue] = await Promise.all([
      this.prisma.order.groupBy({
        by: ["companyId", "fulfillmentMethod"],
        where: COUNTED,
        _count: { _all: true },
      }),
      this.prisma.order.groupBy({
        by: ["companyId"],
        where: { ...COUNTED, placedByStaffId: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.order.groupBy({
        by: ["companyId"],
        where: { ...revenueWhere(), companyId: { not: null } },
        _sum: { totalCents: true, vatCents: true },
      }),
    ]);

    const staffOf = new Map(byStaff.map((row) => [row.companyId, row._count._all]));
    const revenueOf = new Map(revenue.map((row) => [row.companyId, row._sum]));
    const companyIds = new Set(
      byMethod.flatMap((row) => (row.companyId === null ? [] : [row.companyId])),
    );
    return [...companyIds].map((companyId) => {
      const countOf = (method: FulfillmentMethod): number =>
        byMethod.find((row) => row.companyId === companyId && row.fulfillmentMethod === method)
          ?._count._all ?? 0;
      const pickups = countOf(FulfillmentMethod.pickup);
      const deliveries = countOf(FulfillmentMethod.delivery);
      const ttc = revenueOf.get(companyId)?.totalCents ?? 0;
      return {
        companyId,
        orders: pickups + deliveries,
        pickups,
        deliveries,
        placedByStaff: staffOf.get(companyId) ?? 0,
        revenueTtcCents: ttc,
        revenueHtCents: ttc - (revenueOf.get(companyId)?.vatCents ?? 0),
      };
    });
  }
}
