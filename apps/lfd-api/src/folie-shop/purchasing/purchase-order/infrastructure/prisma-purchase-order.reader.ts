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

/** La fiche d'une commande joint en plus le reçu de chaque article. */
const VIEW_INCLUDE = {
  supplier: { select: { name: true } },
  lines: {
    include: { items: { include: { receiptLines: { select: { pieces: true } } } } },
  },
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
      include: VIEW_INCLUDE,
    });
    return row === null ? null : viewOf(row, receivedOf(row));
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

function viewOf(row: ReadRow, received: ReadonlyMap<string, number>): PurchaseOrderView {
  return {
    ...summaryOf(row),
    lines: toSnapshot(row).lines.map(({ unitPriceMinor, items, ...line }) => ({
      ...line,
      priced: unitPriceMinor !== null,
      items: items.map((item) => ({ ...item, received: received.get(item.id) ?? 0 })),
    })),
  };
}

/** Les pièces reçues de chaque article de la commande. */
function receivedOf(row: {
  readonly lines: readonly {
    readonly items: readonly {
      readonly id: string;
      readonly receiptLines: readonly { readonly pieces: number }[];
    }[];
  }[];
}): ReadonlyMap<string, number> {
  return new Map(
    row.lines
      .flatMap((line) => line.items)
      .map((item) => [item.id, item.receiptLines.reduce((sum, line) => sum + line.pieces, 0)]),
  );
}
