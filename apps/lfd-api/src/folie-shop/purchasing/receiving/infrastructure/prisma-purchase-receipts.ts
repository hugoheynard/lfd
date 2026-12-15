import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { ReceivedPieces } from "../../../stock/channels/purchasing/index.js";
import { PurchaseReceipts } from "../domain/ports/purchase-receipts.js";

@Injectable()
export class PrismaPurchaseReceipts extends PurchaseReceipts {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(shipmentId: string, received: readonly ReceivedPieces[]): Promise<void> {
    await this.prisma.folieShopShipmentReceiptLine.createMany({
      data: received.map((line) => ({ ...line, shipmentId })),
    });
  }

  async receivedOf(orderId: string): Promise<ReadonlyMap<string, number>> {
    const rows = await this.prisma.folieShopShipmentReceiptLine.groupBy({
      by: ["orderItemId"],
      where: { orderItem: { line: { orderId } } },
      _sum: { pieces: true },
    });
    return new Map(rows.map((row) => [row.orderItemId, row._sum.pieces ?? 0]));
  }
}
