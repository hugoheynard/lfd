import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CARRYING } from "../../shipment/domain/entities/shipment.js";
import { ShippedOrderPieces, type ShippedOrder } from "../domain/ports/shipped-order-pieces.js";

/** Le verrou de la commande, puis les lignes des conteneurs qui en emportent. */
@Injectable()
export class PrismaShippedOrderPieces extends ShippedOrderPieces {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hold(orderId: string): Promise<ShippedOrder> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."purchase_order" WHERE "id" = ${orderId} FOR UPDATE`;
    const rows = await this.prisma.folieShopShipmentLine.findMany({
      where: {
        orderItem: { line: { orderId } },
        shipment: { status: { in: [...CARRYING] } },
      },
      select: { orderItemId: true, pieces: true, shipment: { select: { reference: true } } },
    });
    const pieces = new Map<string, number>();
    for (const row of rows) {
      pieces.set(row.orderItemId, (pieces.get(row.orderItemId) ?? 0) + row.pieces);
    }
    const shipments = [...new Set(rows.map((row) => row.shipment.reference))].sort();
    return { pieces, shipments };
  }
}
