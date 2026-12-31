import type { CounterParticularPastOrderView } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  PARTICULAR_PAST_ORDERS_LIMIT,
  ParticularPastOrdersReader,
} from "../domain/ports/particular-past-orders.reader.js";
import { orderOriginOf } from "../domain/services/order-origin.js";
import { offerMarkOf, settlementRegimeOf } from "../domain/services/settlement-regime.js";
import { orderLineSaleUnitOf } from "./order-line-row.js";
import { CUSTOMER_VISIBLE } from "./prisma-order.reader.js";

const SELECT = {
  id: true,
  orderNumber: true,
  createdAt: true,
  paymentStatus: true,
  settlementVenue: true,
  intendedSettlement: true,
  offerNature: true,
  placedByStaffId: true,
  fromSubscriptionId: true,
  totalCents: true,
  lines: {
    // Le cadeau d'une promotion ne se reprend pas : ajouté, il deviendrait un achat.
    where: { giftOfferId: null },
    select: {
      sku: true,
      productNameSnapshot: true,
      quantity: true,
      saleUnit: true,
      unitPriceMillicents: true,
    },
  },
} satisfies Prisma.OrderSelect;

/** Adaptateur Prisma : ni adresse, ni note, ni coordonnées ne sortent de la base. */
@Injectable()
export class PrismaParticularPastOrdersReader extends ParticularPastOrdersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async recentOf(buyerUserId: string): Promise<readonly CounterParticularPastOrderView[]> {
    const rows = await this.prisma.order.findMany({
      where: { placedByUserId: buyerUserId, companyId: null, ...CUSTOMER_VISIBLE },
      orderBy: { createdAt: "desc" },
      take: PARTICULAR_PAST_ORDERS_LIMIT,
      select: SELECT,
    });
    return rows.map((row) => ({
      id: row.id,
      orderNumber: row.orderNumber,
      placedAt: row.createdAt.toISOString(),
      origin: orderOriginOf(row),
      settlement: settlementRegimeOf(
        row.paymentStatus,
        row.totalCents,
        row.settlementVenue,
        offerMarkOf(row.offerNature),
        row.intendedSettlement,
      ),
      totalCents: row.totalCents,
      lines: row.lines.map((line) => ({
        sku: line.sku,
        productName: line.productNameSnapshot,
        quantity: line.quantity,
        saleUnit: orderLineSaleUnitOf(line.sku, line.saleUnit),
        unitPriceMillicents: line.unitPriceMillicents,
      })),
    }));
  }
}
