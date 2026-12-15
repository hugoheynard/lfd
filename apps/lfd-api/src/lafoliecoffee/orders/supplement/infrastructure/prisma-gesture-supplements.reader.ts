import { Injectable } from "@nestjs/common";

import { OrderStatus } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  GestureSupplementsReader,
  type GestureSupplement,
} from "../domain/ports/gesture-supplements.reader.js";
import { GESTURE_SUPPLEMENT_KIND } from "./substitution-of-supplement.select.js";

/** Une commande annulée ou non retirée ne porte plus rien. */
const VOID_STATUSES: readonly OrderStatus[] = [OrderStatus.cancelled, OrderStatus.no_show];

/**
 * L'adaptateur de {@link GestureSupplementsReader} : les liens `gesture` de
 * ces origines et les lignes de leur complément, par le client routé — dans
 * l'unité de l'appelant s'il en tient une.
 */
@Injectable()
export class PrismaGestureSupplementsReader extends GestureSupplementsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async onOrigins(originOrderIds: readonly string[]): Promise<readonly GestureSupplement[]> {
    if (originOrderIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.orderSupplement.findMany({
      where: {
        originOrderId: { in: [...originOrderIds] },
        kind: GESTURE_SUPPLEMENT_KIND,
        order: { status: { notIn: [...VOID_STATUSES] } },
      },
      orderBy: { recordedAt: "asc" },
      select: {
        orderId: true,
        originOrderId: true,
        recordedAt: true,
        order: {
          select: {
            orderNumber: true,
            lines: {
              orderBy: { id: "asc" },
              select: { sku: true, quantity: true, saleUnit: true },
            },
          },
        },
      },
    });
    return rows.map((row) => ({
      originOrderId: row.originOrderId,
      supplementOrderId: row.orderId,
      supplementOrderNumber: row.order.orderNumber,
      recordedAt: row.recordedAt,
      articles: row.order.lines.map(({ sku, quantity, saleUnit }) => ({
        sku,
        quantity,
        saleUnit: saleUnit === "weight" ? "weight" : "piece",
      })),
    }));
  }
}
