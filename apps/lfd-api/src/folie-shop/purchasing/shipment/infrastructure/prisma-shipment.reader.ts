import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { ShipmentStatus } from "../domain/entities/shipment.js";
import {
  ShipmentReader,
  type AnnouncedCartonView,
  type ShipmentDetail,
  type ShipmentRecord,
} from "../domain/ports/shipment.reader.js";
import { toSnapshot, type ShipmentWithLines } from "./shipment.mapper.js";

const ITEM_WITH_ORDER = {
  select: {
    itemRef: true,
    line: { select: { order: { select: { id: true, reference: true } } } },
  },
} as const;

const DETAIL_INCLUDE = {
  lines: { include: { orderItem: ITEM_WITH_ORDER } },
  packingLists: {
    where: { replacedAt: null },
    orderBy: { importedAt: "asc" },
    include: {
      cartons: {
        orderBy: { position: "asc" },
        include: { lines: { include: { orderItem: { select: { itemRef: true } } } } },
      },
    },
  },
} as const;

interface CartonRow {
  readonly number: string;
  readonly lines: readonly {
    readonly pieces: number;
    readonly orderItem: { readonly itemRef: string };
  }[];
}

/** Adaptateur Prisma de la lecture des conteneurs : aucun frais n'en sort. */
@Injectable()
export class PrismaShipmentReader extends ShipmentReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(statuses: readonly ShipmentStatus[]): Promise<readonly ShipmentRecord[]> {
    const rows = await this.prisma.folieShopShipment.findMany({
      where: { status: { in: [...statuses] } },
      include: { lines: true },
      orderBy: [{ expectedArrivalOn: { sort: "asc", nulls: "last" } }, { plannedAt: "desc" }],
    });
    return rows.map(recordOf);
  }

  async one(id: string): Promise<ShipmentDetail | null> {
    const row = await this.prisma.folieShopShipment.findUnique({
      where: { id },
      include: DETAIL_INCLUDE,
    });
    if (row === null) {
      return null;
    }
    return {
      ...recordOf(row),
      lines: row.lines
        .map(({ orderItemId, pieces, orderItem }) => ({
          orderItemId,
          orderId: orderItem.line.order.id,
          orderReference: orderItem.line.order.reference,
          sku: orderItem.itemRef,
          pieces,
        }))
        .sort(
          (a, b) => a.orderReference.localeCompare(b.orderReference) || a.sku.localeCompare(b.sku),
        ),
      packingLists: row.packingLists.map((list) => ({
        id: list.id,
        supplierId: list.supplierId,
        fileName: list.fileName,
        importedAt: list.importedAt,
        cartons: list.cartons.map(cartonOf),
      })),
    };
  }
}

function recordOf(row: ShipmentWithLines): ShipmentRecord {
  const snapshot = toSnapshot(row);
  return {
    id: snapshot.id,
    reference: snapshot.reference,
    carrier: snapshot.carrier,
    destinationLocationId: snapshot.destinationLocationId,
    status: snapshot.status,
    departedOn: snapshot.departedOn,
    expectedArrivalOn: snapshot.expectedArrivalOn,
    arrivedOn: snapshot.arrivedOn,
    pieces: snapshot.lines.reduce((sum, line) => sum + line.pieces, 0),
  };
}

/** Le contenu d'un carton par SKU : deux commandes du même SKU s'additionnent. */
function cartonOf(carton: CartonRow): AnnouncedCartonView {
  const bySku = new Map<string, number>();
  for (const { orderItem, pieces } of carton.lines) {
    bySku.set(orderItem.itemRef, (bySku.get(orderItem.itemRef) ?? 0) + pieces);
  }
  const lines = [...bySku].map(([sku, pieces]) => ({ sku, pieces }));
  return { number: carton.number, lines: lines.sort((a, b) => a.sku.localeCompare(b.sku)) };
}
