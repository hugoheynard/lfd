import type { OrderEventOriginView } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { EventOrderOrigins } from "../../channels/commerce/index.js";
import { purchaseOrderStateFromRow } from "../../purchase-order/infrastructure/purchase-order-row.mapper.js";

/**
 * L'événement sous son nom d'aujourd'hui, celui de l'écran où mène le lien ;
 * l'organisateur tel que le bon l'a figé.
 */
@Injectable()
export class PrismaEventOrderOrigins extends EventOrderOrigins {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async originOf(orderId: string): Promise<OrderEventOriginView | null> {
    const row = await this.prisma.eventSupplyOrder.findUnique({
      where: { orderId },
      select: {
        purchaseOrder: true,
        eventOrder: { select: { event: { select: { id: true, name: true } } } },
      },
    });
    if (row === null) {
      return null;
    }
    const { number, content } = purchaseOrderStateFromRow(row.purchaseOrder);
    const { event } = row.eventOrder;
    return {
      eventId: event.id,
      eventName: event.name,
      organizerName: content.organizerName,
      purchaseOrderNumber: number,
    };
  }
}
