import { Injectable } from "@nestjs/common";

import { violatedConstraint } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PurchaseOrder } from "../domain/entities/purchase-order.js";
import type { PurchaseOrderLine } from "../domain/entities/purchase-order-line.js";
import { PurchaseOrderChangedError } from "../domain/errors/purchase-order-errors.js";
import { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { dateColumnOf, ORDER_LINES_INCLUDE, toSnapshot } from "./purchase-order.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture de la commande. Les lignes d'un
 * brouillon se réconcilient avec l'agrégat : une ligne retirée disparaît
 * avec ses pièces (rien ne la cite tant que la commande n'est pas passée),
 * une ligne neuve s'écrit avec ses pièces, un prix se met à jour. Une
 * commande passée n'écrit plus que sa propre ligne et les quantités réduites :
 * la base refuserait le reste.
 *
 * `load` verrouille la ligne (`FOR UPDATE`) jusqu'au `COMMIT` du geste : deux
 * gestes sur la même commande (une clôture à la main, celle d'une réception)
 * passent l'un après l'autre, et le second relit ce que le premier a écrit.
 */
@Injectable()
export class PrismaPurchaseOrderRepository extends PurchaseOrderRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<PurchaseOrder | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."purchase_order" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopPurchaseOrder.findUnique({
      where: { id },
      include: ORDER_LINES_INCLUDE,
    });
    return row === null ? null : PurchaseOrder.rehydrate(toSnapshot(row));
  }

  async save(order: PurchaseOrder): Promise<void> {
    try {
      await this.write(order);
    } catch (error: unknown) {
      throw violatedConstraint(error)?.includes("order_id_position") === true
        ? new PurchaseOrderChangedError()
        : error;
    }
  }

  private async write(order: PurchaseOrder): Promise<void> {
    const { lines, estimatedArrivalOn, ...columns } = order.toPersistence();
    const row = { ...columns, estimatedArrivalOn: dateColumnOf(estimatedArrivalOn) };
    await this.prisma.folieShopPurchaseOrder.upsert({
      where: { id: row.id },
      create: row,
      update: {
        supplierReference: row.supplierReference,
        destinationLocationId: row.destinationLocationId,
        estimatedArrivalOn: row.estimatedArrivalOn,
        status: row.status,
        placedAt: row.placedAt,
        seasonId: row.seasonId,
      },
    });
    if (order.status === "draft") {
      await this.reconcileLines(order.id, lines);
    }
    if (order.status === "placed") {
      await this.writeReductions(order.id, lines);
    }
  }

  private async writeReductions(
    orderId: string,
    lines: readonly PurchaseOrderLine[],
  ): Promise<void> {
    const stored = await this.prisma.folieShopPurchaseOrderItem.findMany({
      where: { line: { orderId } },
      select: { id: true, pieces: true },
    });
    const before = new Map(stored.map((item) => [item.id, item.pieces]));
    for (const { id, pieces } of lines.flatMap((line) => line.items)) {
      if (before.get(id) !== pieces) {
        await this.prisma.folieShopPurchaseOrderItem.update({ where: { id }, data: { pieces } });
      }
    }
  }

  private async reconcileLines(
    orderId: string,
    lines: readonly PurchaseOrderLine[],
  ): Promise<void> {
    const kept = lines.map((line) => line.id);
    await this.prisma.folieShopPurchaseOrderItem.deleteMany({
      where: { line: { orderId }, lineId: { notIn: kept } },
    });
    await this.prisma.folieShopPurchaseOrderLine.deleteMany({
      where: { orderId, id: { notIn: kept } },
    });
    const existing = await this.prisma.folieShopPurchaseOrderLine.findMany({
      where: { orderId },
      select: { id: true, unitPriceMinor: true },
    });
    const prices = new Map(existing.map((line) => [line.id, line.unitPriceMinor]));
    for (const line of lines) {
      await this.writeLine(orderId, line, prices);
    }
  }

  private async writeLine(
    orderId: string,
    line: PurchaseOrderLine,
    prices: ReadonlyMap<string, number | null>,
  ): Promise<void> {
    if (!prices.has(line.id)) {
      const { items, ...columns } = line;
      await this.prisma.folieShopPurchaseOrderLine.create({ data: { ...columns, orderId } });
      await this.prisma.folieShopPurchaseOrderItem.createMany({
        data: items.map((item) => ({
          id: item.id,
          lineId: line.id,
          itemRef: item.sku,
          pieces: item.pieces,
        })),
      });
      return;
    }
    if (prices.get(line.id) !== line.unitPriceMinor) {
      await this.prisma.folieShopPurchaseOrderLine.update({
        where: { id: line.id },
        data: { unitPriceMinor: line.unitPriceMinor },
      });
    }
  }
}
