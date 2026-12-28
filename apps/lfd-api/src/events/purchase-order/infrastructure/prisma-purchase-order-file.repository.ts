import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PurchaseOrderFile } from "../domain/entities/purchase-order-file.js";
import { PurchaseOrderFileRepository } from "../domain/ports/purchase-order-file.repository.js";
import { purchaseOrderColumns, purchaseOrderStateFromRow } from "./purchase-order-row.mapper.js";

/** Adaptateur Prisma d'écriture des bons. Rejoint l'unité de travail ambiante. */
@Injectable()
export class PrismaPurchaseOrderFileRepository extends PurchaseOrderFileRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(orderId: string, supplierId: string): Promise<PurchaseOrderFile> {
    const rows = await this.prisma.eventPurchaseOrder.findMany({ where: { orderId, supplierId } });
    return PurchaseOrderFile.rehydrate(orderId, supplierId, rows.map(purchaseOrderStateFromRow));
  }

  async loadHolding(eventId: string, purchaseOrderId: string): Promise<PurchaseOrderFile | null> {
    const found = await this.prisma.eventPurchaseOrder.findFirst({
      where: { id: purchaseOrderId, order: { eventId } },
      select: { orderId: true, supplierId: true },
    });
    return found === null ? null : this.load(found.orderId, found.supplierId);
  }

  /**
   * Refermer d'abord : l'index partiel n'admet qu'un bon en vigueur par couple, et
   * refuserait l'ordre inverse. Seules les colonnes de fermeture s'écrivent, le
   * déclencheur refuse le reste.
   */
  async save(file: PurchaseOrderFile): Promise<void> {
    for (const { snapshot } of file.closed) {
      const { id, status, closedBy, closedAt } = snapshot;
      await this.prisma.eventPurchaseOrder.update({
        where: { id },
        data: { status, closedBy, closedAt },
      });
    }
    if (file.issued !== null) {
      await this.prisma.eventPurchaseOrder.create({
        data: purchaseOrderColumns(file.issued.snapshot),
      });
    }
  }
}
