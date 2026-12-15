import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  IncomingSupplyReader,
  type IncomingSupply,
} from "../../channels/incoming-supply.reader.js";
import { dayOf } from "../../purchase-order/infrastructure/purchase-order.mapper.js";
import { CARRYING, NOT_RECEIVED } from "../../shipment/domain/entities/shipment.js";
import { optionalDay } from "../../shipment/infrastructure/shipment.mapper.js";
import { IncomingSupplyBoard } from "../domain/ports/incoming-supply-board.js";
import {
  incomingSupplies,
  type OrderedPieces,
  type ShippedPieces,
} from "../domain/services/incoming-supply.js";

/** La lecture publiée au stock : deux requêtes, quel que soit le lot. */
@Injectable()
export class PrismaIncomingSupplyReader extends IncomingSupplyReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async incomingOf(
    skus: readonly string[],
  ): Promise<ReadonlyMap<string, readonly IncomingSupply[]>> {
    const bySku = new Map<string, IncomingSupply[]>();
    if (skus.length === 0) {
      return bySku;
    }
    for (const supply of await readIncoming(this.prisma, { itemRef: { in: [...skus] } })) {
      bySku.set(supply.sku, [...(bySku.get(supply.sku) ?? []), supply]);
    }
    return bySku;
  }
}

/** Tout l'à venir, par la même requête sans filtre de SKU. */
@Injectable()
export class PrismaIncomingSupplyBoard extends IncomingSupplyBoard {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  all(): Promise<readonly IncomingSupply[]> {
    return readIncoming(this.prisma, {});
  }
}

interface SkuFilter {
  readonly itemRef?: { readonly in: string[] };
}

async function readIncoming(
  prisma: PrismaService,
  filter: SkuFilter,
): Promise<readonly IncomingSupply[]> {
  const [ordered, shipped] = await Promise.all([
    orderedPieces(prisma, filter),
    shippedPieces(prisma, filter),
  ]);
  return incomingSupplies(ordered, shipped);
}

async function orderedPieces(
  prisma: PrismaService,
  filter: SkuFilter,
): Promise<readonly OrderedPieces[]> {
  const rows = await prisma.folieShopPurchaseOrderItem.findMany({
    where: { ...filter, line: { order: { status: "placed" } } },
    include: {
      line: { include: { order: true } },
      shipmentLines: { where: { shipment: { status: { in: [...CARRYING] } } } },
      receiptLines: { where: { attached: true } },
    },
  });
  return rows.map(({ itemRef, pieces, line: { order }, shipmentLines, receiptLines }) => ({
    sku: itemRef,
    order: {
      id: order.id,
      reference: order.reference,
      warehouseId: order.destinationLocationId,
      estimatedArrivalOn: dayOf(order.estimatedArrivalOn),
    },
    ordered: pieces,
    shipped: [...shipmentLines, ...receiptLines].reduce((sum, line) => sum + line.pieces, 0),
  }));
}

async function shippedPieces(
  prisma: PrismaService,
  filter: SkuFilter,
): Promise<readonly ShippedPieces[]> {
  const rows = await prisma.folieShopShipmentLine.findMany({
    where: { shipment: { status: { in: [...NOT_RECEIVED] } }, orderItem: filter },
    include: {
      shipment: true,
      orderItem: { include: { line: { include: { order: true } } } },
    },
  });
  return rows.map(({ pieces, shipment, orderItem }) => ({
    sku: orderItem.itemRef,
    pieces,
    shipment: {
      id: shipment.id,
      reference: shipment.reference,
      warehouseId: shipment.destinationLocationId,
      expectedArrivalOn: optionalDay(shipment.expectedArrivalOn),
      arrivedOn: optionalDay(shipment.arrivedOn),
    },
    orderEstimatedArrivalOn: dayOf(orderItem.line.order.estimatedArrivalOn),
  }));
}
