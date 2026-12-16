import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ReceivedValuesReader } from "../../channels/received-values.reader.js";

/** Les lignes valorisées des réceptions validées, additionnées par article de commande. */
@Injectable()
export class PrismaReceivedValuesReader extends ReceivedValuesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async receivedValuesOf(orderItemIds: readonly string[]): Promise<ReadonlyMap<string, bigint>> {
    if (orderItemIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieShopStockReceiptLineValue.findMany({
      where: { line: { orderItemId: { in: [...orderItemIds] }, receipt: { status: "validated" } } },
      select: {
        goodsMillicents: true,
        landedMillicents: true,
        line: { select: { orderItemId: true } },
      },
    });
    const values = new Map<string, bigint>();
    for (const { line, goodsMillicents, landedMillicents } of rows) {
      const before = values.get(line.orderItemId) ?? 0n;
      values.set(line.orderItemId, before + goodsMillicents + landedMillicents);
    }
    return values;
  }
}
