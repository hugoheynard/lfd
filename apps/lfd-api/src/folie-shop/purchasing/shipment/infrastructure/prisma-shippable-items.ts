import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { PurchaseOrderStatus } from "../../purchase-order/domain/entities/purchase-order.js";
import { CARRYING } from "../domain/entities/shipment.js";
import {
  ShippableItemsHold,
  ShippableItemsReader,
  type ShippableItem,
} from "../domain/ports/shippable-items.js";

interface CarriedRow {
  readonly shipmentId: string;
  readonly pieces: number;
}

interface ItemRow {
  readonly id: string;
  readonly itemRef: string;
  readonly pieces: number;
  readonly line: {
    readonly order: {
      readonly id: string;
      readonly reference: string;
      readonly status: PurchaseOrderStatus;
      readonly supplierId: string;
    };
  };
  readonly shipmentLines: readonly CarriedRow[];
  readonly receiptLines: readonly CarriedRow[];
}

/**
 * L'article, sa commande, les lignes des conteneurs qui en emportent, et les
 * pièces reçues d'un conteneur qui ne les annonçait pas : elles ne restent
 * plus à expédier.
 */
const ITEM_SELECT = {
  id: true,
  itemRef: true,
  pieces: true,
  line: {
    select: { order: { select: { id: true, reference: true, status: true, supplierId: true } } },
  },
  shipmentLines: {
    where: { shipment: { status: { in: [...CARRYING] } } },
    select: { shipmentId: true, pieces: true },
  },
  receiptLines: { where: { attached: true }, select: { shipmentId: true, pieces: true } },
};

@Injectable()
export class PrismaShippableItemsReader extends ShippableItemsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofSupplier(
    supplierId: string,
    exceptShipmentId: string | null,
  ): Promise<readonly ShippableItem[]> {
    const rows = await this.prisma.folieShopPurchaseOrderItem.findMany({
      where: {
        OR: [
          { line: { order: { supplierId, status: "placed" } } },
          ...(exceptShipmentId === null
            ? []
            : [
                {
                  line: { order: { supplierId, status: "closed" as const } },
                  shipmentLines: { some: { shipmentId: exceptShipmentId } },
                },
              ]),
        ],
      },
      select: ITEM_SELECT,
      orderBy: [
        { line: { order: { placedAt: "asc" } } },
        { line: { order: { reference: "asc" } } },
        { line: { position: "asc" } },
        { itemRef: "asc" },
      ],
    });
    return rows.map((row) => toItem(row, exceptShipmentId));
  }
}

/** Le verrou porte sur les commandes, dans l'ordre de leurs identifiants. */
@Injectable()
export class PrismaShippableItemsHold extends ShippableItemsHold {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hold(
    orderItemIds: readonly string[],
    exceptShipmentId: string,
  ): Promise<ReadonlyMap<string, ShippableItem>> {
    const ids = [...orderItemIds];
    await this.prisma.$queryRaw`
      SELECT o."id" FROM "folie_shop"."purchase_order" o
       WHERE o."id" IN (
         SELECT l."order_id"
           FROM "folie_shop"."purchase_order_item" i
           JOIN "folie_shop"."purchase_order_line" l ON l."id" = i."line_id"
          WHERE i."id" = ANY(${ids}))
       ORDER BY o."id"
         FOR UPDATE OF o`;
    const rows = await this.prisma.folieShopPurchaseOrderItem.findMany({
      where: { id: { in: ids } },
      select: ITEM_SELECT,
    });
    return new Map(rows.map((row) => [row.id, toItem(row, exceptShipmentId)]));
  }

  async carriedFrom(supplierId: string, shipmentId: string): Promise<readonly string[]> {
    const rows = await this.prisma.folieShopShipmentLine.findMany({
      where: { shipmentId, orderItem: { line: { order: { supplierId } } } },
      select: { orderItemId: true },
    });
    return rows.map((row) => row.orderItemId);
  }
}

function toItem(row: ItemRow, exceptShipmentId: string | null): ShippableItem {
  const { order } = row.line;
  return {
    orderItemId: row.id,
    orderId: order.id,
    orderReference: order.reference,
    orderStatus: order.status,
    supplierId: order.supplierId,
    sku: row.itemRef,
    ordered: row.pieces,
    shippedElsewhere: [...row.shipmentLines, ...row.receiptLines]
      .filter((line) => line.shipmentId !== exceptShipmentId)
      .reduce((sum, line) => sum + line.pieces, 0),
    carriedHere: row.shipmentLines
      .filter((line) => line.shipmentId === exceptShipmentId)
      .reduce((sum, line) => sum + line.pieces, 0),
  };
}
