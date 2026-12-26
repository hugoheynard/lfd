import { Injectable } from "@nestjs/common";

import {
  type DeliveryOrderLine,
  DeliveryOrderLinesReader,
} from "../../../delivery/channels/commerce/index.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { orderLineSaleUnitOf } from "./order-line-row.js";
import { preparedLinesByOrder, type PreparedLineRow } from "./prepared-lines.query.js";

/**
 * **Les lignes d'une commande, relayées au colisage** — l'adaptateur de
 * `DeliveryOrderLinesReader` (plan de tournée, lot 4 bis, L4b-C4).
 *
 * Le SKU, le nom figé et la quantité, cadeau compris ; **aucun montant**. Lu par identifiant
 * de commande pour le personnel du fournil (surface d'administration), comme
 * `PrismaDeliveryOrdersReader.byIds` : aucun mur de société à poser.
 */
@Injectable()
export class PrismaDeliveryOrderLinesReader extends DeliveryOrderLinesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async linesOf(orderId: string): Promise<readonly DeliveryOrderLine[]> {
    return (await this.linesOfMany([orderId])).get(orderId) ?? [];
  }

  async linesOfMany(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly DeliveryOrderLine[]>> {
    const prepared = await preparedLinesByOrder(this.prisma, orderIds);
    return new Map([...prepared].map(([orderId, lines]) => [orderId, lines.map(toLine)]));
  }
}

function toLine(row: PreparedLineRow): DeliveryOrderLine {
  return {
    sku: row.sku,
    name: row.productNameSnapshot,
    quantity: row.quantity,
    saleUnit: orderLineSaleUnitOf(row.sku, row.saleUnit),
  };
}
