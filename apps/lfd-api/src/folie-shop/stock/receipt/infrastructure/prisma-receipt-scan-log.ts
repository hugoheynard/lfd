import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ReceiptScanLog } from "../domain/ports/receipt-scan-log.js";

@Injectable()
export class PrismaReceiptScanLog extends ReceiptScanLog {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async known(receiptId: string, scanIds: readonly string[]): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.folieShopStockReceiptScan.findMany({
      where: { receiptId, scanId: { in: [...scanIds] } },
      select: { scanId: true },
    });
    return new Set(rows.map((row) => row.scanId));
  }
}
