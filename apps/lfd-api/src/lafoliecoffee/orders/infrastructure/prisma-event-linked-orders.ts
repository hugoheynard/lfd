import { Injectable } from "@nestjs/common";

import {
  type EventLinkedOrder,
  EventLinkedOrders,
} from "../../../events/channels/commerce/index.js";
import { CorruptedRecordError } from "../../../platform/database/json-columns.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { orderLifeStateOf, type OrderLifeState } from "./order-life-state.js";

const STATE: Readonly<Record<OrderLifeState, EventLinkedOrder["state"]>> = {
  open: "open",
  handed_over: "done",
  cancelled: "cancelled",
};

/** **Les commandes parties d'un bon**, rendues à l'événement : ni montant, ni client. */
@Injectable()
export class PrismaEventLinkedOrders extends EventLinkedOrders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find(orderIds: readonly string[]): Promise<readonly EventLinkedOrder[]> {
    if (orderIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] } },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        handedOverAt: true,
        requestedDeliveryDate: true,
      },
    });
    return rows.map((row) => ({
      orderId: row.id,
      orderNumber: row.orderNumber,
      day: dayOf(row.requestedDeliveryDate),
      state: STATE[orderLifeStateOf(row)],
    }));
  }
}

/** Le contrat du comptoir exige le jour : sans lui, la ligne n'est pas une de ces commandes. */
function dayOf(date: Date | null): string {
  if (date === null) {
    throw new CorruptedRecordError("orders.requested_delivery_date");
  }
  return date.toISOString().slice(0, 10);
}
