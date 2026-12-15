import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  ArrivedShipmentsReader,
  type AnnouncedShipment,
  type AwaitedShipment,
} from "../../../stock/channels/purchasing/index.js";
import { dayOf } from "../../purchase-order/infrastructure/purchase-order.mapper.js";
import { SHIPMENT_STATUS_WORDS } from "../../shipment/domain/entities/shipment.js";
import { ORDER_OF_ITEM, orderItemReference } from "./order-item-reference.mapper.js";

/** Adaptateur Prisma des conteneurs à recevoir : aucun prix ni frais n'en sort. */
@Injectable()
export class PrismaArrivedShipmentsReader extends ArrivedShipmentsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async awaiting(): Promise<readonly AwaitedShipment[]> {
    const rows = await this.prisma.folieShopShipment.findMany({
      where: { status: "arrived" },
      include: { lines: { select: { pieces: true } } },
      orderBy: [{ arrivedOn: "asc" }, { plannedAt: "asc" }],
    });
    return rows.flatMap((row) =>
      row.arrivedOn === null
        ? []
        : [
            {
              id: row.id,
              reference: row.reference,
              warehouseId: row.destinationLocationId,
              arrivedOn: dayOf(row.arrivedOn),
              pieces: row.lines.reduce((sum, line) => sum + line.pieces, 0),
            },
          ],
    );
  }

  async announced(shipmentId: string): Promise<AnnouncedShipment | null> {
    const row = await this.prisma.folieShopShipment.findUnique({
      where: { id: shipmentId },
      include: {
        lines: {
          include: { orderItem: { include: ORDER_OF_ITEM } },
          orderBy: [
            { orderItem: { line: { order: { placedAt: "asc" } } } },
            { orderItem: { line: { order: { reference: "asc" } } } },
            { orderItem: { line: { position: "asc" } } },
            { orderItem: { itemRef: "asc" } },
          ],
        },
      },
    });
    if (row === null) {
      return null;
    }
    return {
      id: row.id,
      reference: row.reference,
      warehouseId: row.destinationLocationId,
      awaitsReceipt: row.status === "arrived",
      stateLabel: SHIPMENT_STATUS_WORDS[row.status],
      lines: row.lines.map(({ pieces, orderItem }) => ({
        ...orderItemReference(orderItem),
        pieces,
      })),
    };
  }
}
