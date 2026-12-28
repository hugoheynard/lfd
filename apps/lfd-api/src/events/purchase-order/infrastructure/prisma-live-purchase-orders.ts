import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { LivePurchaseOrder } from "../../event/domain/entities/event-order-book.js";
import { LivePurchaseOrders } from "../domain/ports/live-purchase-orders.js";

@Injectable()
export class PrismaLivePurchaseOrders extends LivePurchaseOrders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofOrder(orderId: string): Promise<readonly LivePurchaseOrder[]> {
    const rows = await this.prisma.eventPurchaseOrder.findMany({
      where: { orderId, status: "issued" },
      select: { number: true, supplier: { select: { name: true } } },
      orderBy: { number: "asc" },
    });
    return rows.map(({ number, supplier }) => ({ number, supplierName: supplier.name }));
  }
}
