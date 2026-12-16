import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { NOT_RECEIVED } from "../../shipment/domain/entities/shipment.js";
import type { InvoiceableItem } from "../domain/entities/invoice-line.js";
import {
  InvoiceableItemsHold,
  InvoiceableItemsReader,
  OrderedItemsReader,
} from "../domain/ports/invoiceable-items.js";

/** L'article, sa ligne (elle porte le prix), sa commande, et ce qui en est en chemin. */
const ITEM_SELECT = {
  id: true,
  itemRef: true,
  pieces: true,
  line: {
    select: {
      unitPriceMinor: true,
      order: {
        select: {
          id: true,
          reference: true,
          status: true,
          placedAt: true,
          supplierId: true,
          currencyCode: true,
        },
      },
    },
  },
  shipmentLines: {
    where: { shipment: { status: { in: [...NOT_RECEIVED] } } },
    select: { pieces: true },
  },
} satisfies Prisma.FolieShopPurchaseOrderItemSelect;

type ItemRow = Prisma.FolieShopPurchaseOrderItemGetPayload<{ select: typeof ITEM_SELECT }>;

@Injectable()
export class PrismaInvoiceableItemsReader extends InvoiceableItemsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async itemsOf(orderItemIds: readonly string[]): Promise<ReadonlyMap<string, InvoiceableItem>> {
    const rows = await this.prisma.folieShopPurchaseOrderItem.findMany({
      where: { id: { in: [...orderItemIds] } },
      select: ITEM_SELECT,
    });
    return new Map(rows.map((row) => [row.id, toItem(row)]));
  }
}

/** Dans l'ordre des commandes, puis de leurs lignes. */
@Injectable()
export class PrismaOrderedItemsReader extends OrderedItemsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async itemsOfOrders(orderIds: readonly string[]): Promise<ReadonlyMap<string, InvoiceableItem>> {
    const rows = await this.prisma.folieShopPurchaseOrderItem.findMany({
      where: { line: { orderId: { in: [...orderIds] } } },
      select: ITEM_SELECT,
      orderBy: [
        { line: { order: { reference: "asc" } } },
        { line: { position: "asc" } },
        { id: "asc" },
      ],
    });
    return new Map(rows.map((row) => [row.id, toItem(row)]));
  }
}

/** Le verrou porte sur les commandes, dans l'ordre de leurs identifiants ; la lecture vient après. */
@Injectable()
export class PrismaInvoiceableItemsHold extends InvoiceableItemsHold {
  constructor(
    private readonly prisma: PrismaService,
    private readonly items: InvoiceableItemsReader,
  ) {
    super();
  }

  async hold(orderItemIds: readonly string[]): Promise<ReadonlyMap<string, InvoiceableItem>> {
    await this.prisma.$queryRaw`
      SELECT o."id" FROM "folie_shop"."purchase_order" o
       WHERE o."id" IN (
         SELECT l."order_id"
           FROM "folie_shop"."purchase_order_item" i
           JOIN "folie_shop"."purchase_order_line" l ON l."id" = i."line_id"
          WHERE i."id" = ANY(${[...orderItemIds]}))
       ORDER BY o."id"
         FOR UPDATE OF o`;
    return this.items.itemsOf(orderItemIds);
  }
}

function toItem(row: ItemRow): InvoiceableItem {
  const { order, unitPriceMinor } = row.line;
  return {
    orderItemId: row.id,
    orderId: order.id,
    orderReference: order.reference,
    orderStatus: order.status,
    placed: order.placedAt !== null,
    supplierId: order.supplierId,
    currencyCode: order.currencyCode,
    sku: row.itemRef,
    ordered: row.pieces,
    // Une commande ne se passe qu'avec un prix sur chaque ligne ; un brouillon est refusé avant de le lire.
    unitPriceMinor: unitPriceMinor ?? 0,
    enRoute: row.shipmentLines.reduce((sum, line) => sum + line.pieces, 0),
  };
}
