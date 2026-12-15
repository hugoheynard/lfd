import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { TransferPick } from "../domain/entities/transfer-state.js";
import { PendingPicksReader } from "../domain/ports/pending-picks.reader.js";

@Injectable()
export class PrismaPendingPicksReader extends PendingPicksReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async pendingAt(locationId: string, exceptTransferId: string): Promise<readonly TransferPick[]> {
    const rows = await this.prisma.folieShopStockTransferPick.findMany({
      where: {
        transferId: { not: exceptTransferId },
        transfer: { originId: locationId, status: "prepared" },
      },
    });
    return rows.map(({ binId, itemRef, quantity }) => ({ binId, sku: itemRef, quantity }));
  }
}
