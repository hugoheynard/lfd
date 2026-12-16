import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  ReceivedQuantitiesReader,
  type ReceivedQuantity,
} from "../../channels/received-quantities.reader.js";

/** Les lignes des réceptions validées qui ont reçu des pièces, la plus ancienne d'abord. */
@Injectable()
export class PrismaReceivedQuantitiesReader extends ReceivedQuantitiesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async receivedOf(
    orderItemIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly ReceivedQuantity[]>> {
    if (orderItemIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieShopStockReceiptLine.findMany({
      where: { orderItemId: { in: [...orderItemIds] }, receipt: { status: "validated" } },
      select: { orderItemId: true, receiptId: true, good: true, damaged: true },
      orderBy: [{ receipt: { validatedAt: "asc" } }, { receiptId: "asc" }],
    });
    const received = new Map<string, ReceivedQuantity[]>();
    for (const { orderItemId, receiptId, good, damaged } of rows) {
      const pieces = (good ?? 0) + (damaged ?? 0);
      if (pieces > 0) {
        received.set(orderItemId, [...(received.get(orderItemId) ?? []), { receiptId, pieces }]);
      }
    }
    return received;
  }
}
