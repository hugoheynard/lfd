import { cartAdjustmentSchema } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ExternalOrderNumber } from "../../domain/value-objects/external-order-number.js";
import { promotionBuyerKindOf } from "../../domain/value-objects/order-promotion-buyer-kind.js";
import {
  buyerKindOf,
  promotionBuyerKindColumnOf,
} from "../../infrastructure/order-buyer-kind.column.js";
import { ORDER_GIFT_SELECT } from "../../infrastructure/order-gift.columns.js";
import {
  frozenLabelOf,
  REVISABLE_ORDER_DISCOUNTS_SELECT,
  revisableDiscountOf,
} from "../../revision/infrastructure/revisable-discounts.columns.js";
import {
  giftFieldOf,
  REVISABLE_LINE_SELECT,
  revisableLineSnapshotOf,
} from "../../revision/infrastructure/revisable-order.row.js";
import {
  BackorderReplayReader,
  type BackorderOriginReplay,
} from "../domain/ports/backorder-replay.reader.js";

/**
 * Le prix d'origine d'un reliquat, relu sur la commande d'origine avec les
 * colonnes et les mappers de la révision : une ligne figée et une remise
 * active se lisent ici comme la révision les lit, pour un rejeu identique.
 */
@Injectable()
export class PrismaBackorderReplayReader extends BackorderReplayReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async replayOf(originOrderId: string): Promise<BackorderOriginReplay | null> {
    const row = await this.prisma.order.findUnique({
      where: { id: originOrderId },
      select: {
        id: true,
        orderNumber: true,
        settlementVenue: true,
        discountPromotionId: true,
        discountAdjustment: true,
        discountLabel: true,
        discountCents: true,
        discountTtcCents: true,
        externalOrderNumber: true,
        separateInvoiceOrderId: true,
        buyerKind: true,
        promotionBuyerKind: true,
        lines: { select: REVISABLE_LINE_SELECT, orderBy: { sku: "asc" } },
        gift: ORDER_GIFT_SELECT,
        discounts: REVISABLE_ORDER_DISCOUNTS_SELECT,
      },
    });
    if (row === null) {
      return null;
    }
    return {
      originOrderNumber: row.orderNumber,
      settlementVenue: row.settlementVenue,
      lines: row.lines.map(revisableLineSnapshotOf),
      ...giftFieldOf(row.gift),
      replayable: {
        activeDiscounts: row.discounts.map((discount) =>
          revisableDiscountOf(row.id, discount, row.lines),
        ),
        discountPromotionId: row.discountPromotionId,
        discountAdjustment:
          row.discountAdjustment === null
            ? null
            : cartAdjustmentSchema.parse(row.discountAdjustment),
        discountLabel: frozenLabelOf(row.discountLabel),
        discountCents: row.discountCents,
        discountTtcCents: row.discountTtcCents,
      },
      externalOrderNumber: ExternalOrderNumber.stored(row.externalOrderNumber),
      ...(row.separateInvoiceOrderId === null
        ? {}
        : { separateInvoiceOrderId: row.separateInvoiceOrderId }),
      promotionBuyerKind: promotionBuyerKindOf({
        buyerKind: buyerKindOf(row.id, row.buyerKind),
        promotionBuyerKind: promotionBuyerKindColumnOf(row.id, row.promotionBuyerKind),
      }),
    };
  }
}
