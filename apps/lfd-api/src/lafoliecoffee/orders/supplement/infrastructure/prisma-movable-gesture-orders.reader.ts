import { orderLineGestureSchema } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { OrderStatus } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { orderLineSaleUnitOf } from "../../infrastructure/order-line-row.js";
import {
  MovableGestureOrdersReader,
  type MovableGestureLine,
  type MovableGestureOrder,
} from "../domain/ports/movable-gesture-orders.reader.js";
import { GESTURE_SUPPLEMENT_KIND } from "./substitution-of-supplement.select.js";

/** Annulé — ramené compris —, un complément n'a plus rien à ramener. */
const VOID_STATUSES: readonly OrderStatus[] = [OrderStatus.cancelled, OrderStatus.no_show];

/**
 * L'adaptateur de {@link MovableGestureOrdersReader} : les liens `gesture` de
 * l'origine, leur commande et ses lignes, par le client routé — sous le verrou
 * de l'appelant s'il en tient un.
 */
@Injectable()
export class PrismaMovableGestureOrdersReader extends MovableGestureOrdersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async onOrigin(originOrderId: string): Promise<readonly MovableGestureOrder[]> {
    const rows = await this.prisma.orderSupplement.findMany({
      where: {
        originOrderId,
        kind: GESTURE_SUPPLEMENT_KIND,
        order: { status: { notIn: [...VOID_STATUSES] } },
      },
      orderBy: { recordedAt: "asc" },
      select: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            vatCents: true,
            totalCents: true,
            lines: {
              orderBy: { id: "asc" },
              select: {
                sku: true,
                saleUnit: true,
                quantity: true,
                unitPriceMillicents: true,
                lineTotalCents: true,
                pricingGesture: true,
              },
            },
          },
        },
      },
    });
    return rows.map(({ order }) => ({
      orderId: order.id,
      orderNumber: order.orderNumber,
      handedOver: order.status === OrderStatus.fulfilled,
      totalHtCents: order.totalCents - order.vatCents,
      totalCents: order.totalCents,
      lines: order.lines.map(({ pricingGesture, saleUnit, ...line }) => ({
        ...line,
        saleUnit: orderLineSaleUnitOf(line.sku, saleUnit),
        gesture: gestureOf(pricingGesture),
      })),
    }));
  }
}

function gestureOf(column: unknown): MovableGestureLine["gesture"] {
  const parsed = orderLineGestureSchema.safeParse(column);
  if (!parsed.success) {
    return null;
  }
  const { mode, value, chainUnitMillicents, reasonCode } = parsed.data;
  return { mode, value: value ?? null, chainUnitMillicents, reasonCode };
}
