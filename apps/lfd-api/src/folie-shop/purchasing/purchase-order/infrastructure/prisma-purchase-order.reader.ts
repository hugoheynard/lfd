import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CARRYING } from "../../shipment/domain/entities/shipment.js";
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
  season: { select: { code: true } },
  lines: { include: { items: true } },
} as const;

/** La fiche d'une commande joint en plus l'expédié et le reçu de chaque article. */
const VIEW_INCLUDE = {
  supplier: { select: { name: true } },
  season: { select: { code: true } },
  lines: {
    include: {
      items: {
        include: {
          shipmentLines: {
            where: { shipment: { status: { in: [...CARRYING] } } },
            select: { pieces: true },
          },
          receiptLines: { select: { pieces: true, attached: true } },
        },
      },
    },
  },
} satisfies Prisma.FolieShopPurchaseOrderInclude;

type ReadRow = OrderWithLines & {
  readonly supplier: { readonly name: string };
  readonly season: { readonly code: string } | null;
};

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
    return row === null ? null : viewOf(row, progressOf(row));
  }
}

function summaryOf(row: ReadRow): PurchaseOrderSummary {
  const { lines, ...order } = toSnapshot(row);
  return {
    ...order,
    supplierName: row.supplier.name,
    seasonCode: row.season?.code ?? null,
    pieces: lines.reduce((sum, line) => sum + linePieces(line), 0),
  };
}

function viewOf(row: ReadRow, progress: ReadonlyMap<string, ItemProgress>): PurchaseOrderView {
  return {
    ...summaryOf(row),
    lines: toSnapshot(row).lines.map(({ unitPriceMinor, items, ...line }) => ({
      ...line,
      priced: unitPriceMinor !== null,
      items: items.map((item) => ({ ...item, ...(progress.get(item.id) ?? NOTHING_MOVED) })),
    })),
  };
}

interface ItemProgress {
  readonly shipped: number;
  readonly received: number;
}

const NOTHING_MOVED: ItemProgress = { shipped: 0, received: 0 };

/** L'expédié et le reçu de chaque article ; la même règle que `PrismaShippedOrderPieces`, sans son verrou. */
function progressOf(row: {
  readonly lines: readonly {
    readonly items: readonly {
      readonly id: string;
      readonly shipmentLines: readonly { readonly pieces: number }[];
      readonly receiptLines: readonly { readonly pieces: number; readonly attached: boolean }[];
    }[];
  }[];
}): ReadonlyMap<string, ItemProgress> {
  return new Map(
    row.lines
      .flatMap((line) => line.items)
      .map(({ id, shipmentLines, receiptLines }) => [
        id,
        {
          shipped: sum([...shipmentLines, ...receiptLines.filter(({ attached }) => attached)]),
          received: sum(receiptLines),
        },
      ]),
  );
}

function sum(lines: readonly { readonly pieces: number }[]): number {
  return lines.reduce((total, { pieces }) => total + pieces, 0);
}
