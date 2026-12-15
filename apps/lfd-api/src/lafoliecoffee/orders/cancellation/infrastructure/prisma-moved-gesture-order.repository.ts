import { Injectable } from "@nestjs/common";

import { OrderStatus } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { DUPLICATE_CAUSE } from "../../supplement/infrastructure/moved-gesture-order.js";
import { GESTURE_SUPPLEMENT_KIND } from "../../supplement/infrastructure/substitution-of-supplement.select.js";
import {
  MovedGestureOrderRepository,
  type CancelledGestureOrder,
  type MovedGestureOrderRecord,
} from "../domain/ports/moved-gesture-order.repository.js";

const STAFF = "staff";

/**
 * L'adaptateur de {@link MovedGestureOrderRepository} : les colonnes d'une
 * annulation constatée « doublon » (CHECK `orders_cancellation_*`), posées sur
 * une commande REMISE — ce qu'aucune autre écriture ne fait. Le règlement reste
 * le sien (`not_required`) : ce n'est pas une tentative de carte abandonnée.
 */
@Injectable()
export class PrismaMovedGestureOrderRepository extends MovedGestureOrderRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async cancelMovedToNote(record: MovedGestureOrderRecord): Promise<CancelledGestureOrder | null> {
    const { count } = await this.prisma.order.updateMany({
      where: {
        id: record.orderId,
        status: OrderStatus.fulfilled,
        supplementOf: {
          is: { kind: GESTURE_SUPPLEMENT_KIND, originOrderId: record.keptOrderId },
        },
      },
      data: {
        status: OrderStatus.cancelled,
        cancelledAt: record.cancelledAt,
        cancelledBy: record.cancelledBy,
        cancelledByKind: STAFF,
        cancellationReason: record.reason,
        cancellationObservedCause: DUPLICATE_CAUSE,
        cancellationKeptOrderId: record.keptOrderId,
      },
    });
    if (count !== 1) {
      return null;
    }
    const row = await this.prisma.order.findUniqueOrThrow({
      where: { id: record.orderId },
      select: {
        orderNumber: true,
        totalCents: true,
        vatCents: true,
        supplementOf: { select: { originOrder: { select: { orderNumber: true } } } },
      },
    });
    return {
      orderNumber: row.orderNumber,
      keptOrderNumber: row.supplementOf?.originOrder.orderNumber ?? record.keptOrderId,
      totalHtCents: row.totalCents - row.vatCents,
      totalCents: row.totalCents,
    };
  }
}
