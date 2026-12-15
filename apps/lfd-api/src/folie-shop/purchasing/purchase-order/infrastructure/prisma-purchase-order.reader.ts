import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { PurchaseOrderStatus } from "../domain/entities/purchase-order.js";
import { linePieces } from "../domain/entities/purchase-order-line.js";
import {
  PurchaseOrderReader,
  type PurchaseOrderSummary,
  type PurchaseOrderView,
} from "../domain/ports/purchase-order.reader.js";
import { toSnapshot, type OrderWithLines } from "./purchase-order.mapper.js";

const READ_INCLUDE = {
  supplier: { select: { name: true } },
  lines: { include: { items: true } },
} as const;

type ReadRow = OrderWithLines & { readonly supplier: { readonly name: string } };

/**
 * Adaptateur Prisma de la lecture des commandes pour les achats. Aucun prix
 * n'en sort : une ligne dit seulement si le sien est posé.
 */
@Injectable()
export class PrismaPurchaseOrderReader extends PurchaseOrderReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(status: PurchaseOrderStatus): Promise<readonly PurchaseOrderSummary[]> {
    const rows = await this.prisma.folieShopPurchaseOrder.findMany({
      where: { status },
      include: READ_INCLUDE,
      orderBy: [{ draftedAt: "desc" }, { reference: "desc" }],
    });
    return rows.map((row) => summaryOf(row));
  }

  async one(id: string): Promise<PurchaseOrderView | null> {
    const row = await this.prisma.folieShopPurchaseOrder.findUnique({
      where: { id },
      include: READ_INCLUDE,
    });
    return row === null ? null : viewOf(row);
  }
}

function summaryOf(row: ReadRow): PurchaseOrderSummary {
  const { lines, ...order } = toSnapshot(row);
  return {
    ...order,
    supplierName: row.supplier.name,
    pieces: lines.reduce((sum, line) => sum + linePieces(line), 0),
  };
}

function viewOf(row: ReadRow): PurchaseOrderView {
  return {
    ...summaryOf(row),
    lines: toSnapshot(row).lines.map(({ unitPriceMinor, ...line }) => ({
      ...line,
      priced: unitPriceMinor !== null,
    })),
  };
}
