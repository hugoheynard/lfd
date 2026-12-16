import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { ScanPhase } from "../domain/entities/transfer-state.js";
import { TransferScanLog } from "../domain/ports/transfer-scan-log.js";

@Injectable()
export class PrismaTransferScanLog extends TransferScanLog {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async known(
    transferId: string,
    phase: ScanPhase,
    scanIds: readonly string[],
  ): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.folieShopStockTransferScan.findMany({
      where: { transferId, phase, scanId: { in: [...scanIds] } },
      select: { scanId: true },
    });
    return new Set(rows.map((row) => row.scanId));
  }
}
