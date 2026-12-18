import { Injectable } from "@nestjs/common";

import { FIRST_SHIPMENT_RANK } from "../../../production/channels/commerce/index.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  ShortfallLetterReader,
  type ShortfallLetterSubject,
} from "../domain/ports/shortfall-letter.reader.js";
import { offerMarkOf, settlementRegimeOf } from "../domain/services/settlement-regime.js";
import { orderLineSaleUnitOf } from "./order-line-row.js";
import { orderLocaleOf } from "./order-locale-column.js";
import { shortfallLinesOf } from "./prisma-order-shortfall.repository.js";
import { settlementVenueOf } from "./settlement-venue.column.js";

/**
 * La proposition « Écrire au client » (E6d) — par le client routé, sans
 * verrou. Sur le manque de la commande, rang 1, comme son écriture
 * (`PrismaShortfallNoticeRepository`, plan E7 reliquat, LB).
 */
@Injectable()
export class PrismaShortfallLetterReader extends ShortfallLetterReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async subjectOf(orderId: string): Promise<ShortfallLetterSubject | null> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        orderNumber: true,
        locale: true,
        paymentStatus: true,
        settlementVenue: true,
        intendedSettlement: true,
        offerNature: true,
        totalCents: true,
        shortfalls: {
          where: { rank: FIRST_SHIPMENT_RANK },
          select: { lines: true, decision: { select: { customerNotifiedAt: true } } },
        },
        lines: { select: { sku: true, productNameSnapshot: true, saleUnit: true } },
      },
    });
    const shortfall = row?.shortfalls[0];
    if (row === null || shortfall === undefined) {
      return null;
    }
    const { decision, lines } = shortfall;
    if (decision === null || lines === null) {
      return null;
    }
    return {
      reference: row.orderNumber,
      locale: orderLocaleOf(row.locale),
      settlementRegime: settlementRegimeOf(
        row.paymentStatus,
        row.totalCents,
        settlementVenueOf(orderId, row.settlementVenue),
        offerMarkOf(row.offerNature),
        row.intendedSettlement,
      ),
      notified: decision.customerNotifiedAt !== null,
      lines: shortfallLinesOf(lines),
      names: new Map(row.lines.map((line) => [line.sku, line.productNameSnapshot])),
      units: new Map(
        row.lines.map((line) => [line.sku, orderLineSaleUnitOf(line.sku, line.saleUnit)]),
      ),
    };
  }
}
