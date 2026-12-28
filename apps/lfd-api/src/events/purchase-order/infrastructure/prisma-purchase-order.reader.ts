import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { eventSupplierKindFrom } from "../../supplier/infrastructure/event-supplier-row.js";
import {
  PurchaseOrderReader,
  type PurchaseOrderWithHistory,
} from "../domain/ports/purchase-order.reader.js";
import { purchaseOrderStateFromRow } from "./purchase-order-row.mapper.js";

/** Adaptateur Prisma de lecture d'un bon et de ses autres versions. */
@Injectable()
export class PrismaPurchaseOrderReader extends PurchaseOrderReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async find(eventId: string, purchaseOrderId: string): Promise<PurchaseOrderWithHistory | null> {
    const row = await this.prisma.eventPurchaseOrder.findFirst({
      where: { id: purchaseOrderId, order: { eventId } },
      include: { supplier: { select: { kind: true } } },
    });
    if (row === null) {
      return null;
    }
    const { orderId, supplierId } = row;
    const [previous, latest] = await Promise.all([
      this.prisma.eventPurchaseOrder.findUnique({
        where: {
          orderId_supplierId_version: { orderId, supplierId, version: row.version - 1 },
        },
      }),
      this.prisma.eventPurchaseOrder.aggregate({
        where: { orderId, supplierId },
        _max: { version: true },
      }),
    ]);
    return {
      order: purchaseOrderStateFromRow(row),
      previous: previous === null ? null : purchaseOrderStateFromRow(previous),
      latestVersion: latest._max.version ?? row.version,
      supplierKind: eventSupplierKindFrom(row.supplier.kind),
    };
  }
}
