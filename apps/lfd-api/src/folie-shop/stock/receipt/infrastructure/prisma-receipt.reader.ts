import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { ReceiptSnapshot, ReceiptStatus } from "../domain/entities/receipt-state.js";
import { ReceiptReader, type ReceiptSummary } from "../domain/ports/receipt.reader.js";
import { RECEIPT_PARTS, toSnapshot } from "./stock-receipt.mapper.js";

/** Adaptateur Prisma de la lecture des réceptions : aucune valeur n'en sort. */
@Injectable()
export class PrismaReceiptReader extends ReceiptReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  list(status: ReceiptStatus): Promise<readonly ReceiptSummary[]> {
    return this.prisma.folieShopStockReceipt.findMany({
      where: { status },
      select: {
        id: true,
        shipmentId: true,
        shipmentReference: true,
        warehouseId: true,
        status: true,
        openedAt: true,
        validatedAt: true,
      },
      orderBy: [{ openedAt: "desc" }, { id: "desc" }],
    });
  }

  async one(id: string): Promise<ReceiptSnapshot | null> {
    const row = await this.prisma.folieShopStockReceipt.findUnique({
      where: { id },
      include: RECEIPT_PARTS,
    });
    return row === null ? null : toSnapshot(row);
  }

  async openedFor(shipmentIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (shipmentIds.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.folieShopStockReceipt.findMany({
      where: { shipmentId: { in: [...shipmentIds] } },
      select: { shipmentId: true },
    });
    return new Set(rows.map((row) => row.shipmentId));
  }
}
