import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  AttachableItemsReader,
  type AttachableItem,
} from "../../../stock/channels/purchasing/index.js";
import { CARRYING } from "../../shipment/domain/entities/shipment.js";
import { ORDER_OF_ITEM, orderItemReference } from "./order-item-reference.mapper.js";

/**
 * Les articles de ce SKU que les fournisseurs du conteneur doivent encore, ou
 * ont déjà livrés : le surplus d'un article épuisé se rattache aussi.
 */
@Injectable()
export class PrismaAttachableItemsReader extends AttachableItemsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async attachableOf(shipmentId: string, sku: string): Promise<readonly AttachableItem[]> {
    const rows = await this.prisma.folieShopPurchaseOrderItem.findMany({
      where: {
        itemRef: sku,
        line: {
          order: {
            status: "placed",
            supplier: {
              orders: {
                some: {
                  lines: { some: { items: { some: { shipmentLines: { some: { shipmentId } } } } } },
                },
              },
            },
          },
        },
      },
      include: {
        ...ORDER_OF_ITEM,
        shipmentLines: {
          where: { shipment: { status: { in: [...CARRYING] } } },
          select: { pieces: true },
        },
        receiptLines: { where: { attached: true }, select: { pieces: true } },
      },
      orderBy: [
        { line: { order: { placedAt: "asc" } } },
        { line: { order: { reference: "asc" } } },
        { line: { position: "asc" } },
      ],
    });
    return rows.map(({ shipmentLines, receiptLines, ...item }) => {
      const carried = [...shipmentLines, ...receiptLines].reduce((sum, row) => sum + row.pieces, 0);
      return { ...orderItemReference(item), remaining: Math.max(0, item.pieces - carried) };
    });
  }
}
