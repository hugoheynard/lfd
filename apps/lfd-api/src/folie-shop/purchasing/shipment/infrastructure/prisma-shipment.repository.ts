import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { Shipment, type ShipmentLine } from "../domain/entities/shipment.js";
import { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { shipmentColumns, toSnapshot } from "./shipment.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture du conteneur. `load` verrouille la
 * ligne (`FOR UPDATE`) jusqu'au `COMMIT` du geste. `save` écrit le conteneur,
 * puis rapproche ses lignes : retirées d'abord, posées ou corrigées ensuite ;
 * une ligne inchangée ne s'écrit pas.
 */
@Injectable()
export class PrismaShipmentRepository extends ShipmentRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<Shipment | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."shipment" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopShipment.findUnique({
      where: { id },
      include: { lines: true },
    });
    return row === null ? null : Shipment.rehydrate(toSnapshot(row));
  }

  async save(shipment: Shipment): Promise<void> {
    const snapshot = shipment.toPersistence();
    const { id, plannedAt, ...columns } = shipmentColumns(snapshot);
    await this.prisma.folieShopShipment.upsert({
      where: { id },
      create: { id, plannedAt, ...columns },
      update: columns,
    });
    await this.reconcileLines(id, snapshot.lines);
  }

  private async reconcileLines(shipmentId: string, lines: readonly ShipmentLine[]): Promise<void> {
    const stored = await this.prisma.folieShopShipmentLine.findMany({ where: { shipmentId } });
    const kept = new Set(lines.map((line) => line.orderItemId));
    const removed = stored.filter((row) => !kept.has(row.orderItemId));
    if (removed.length > 0) {
      await this.prisma.folieShopShipmentLine.deleteMany({
        where: { shipmentId, orderItemId: { in: removed.map((row) => row.orderItemId) } },
      });
    }
    const before = new Map(stored.map((row) => [row.orderItemId, row.pieces]));
    const added = lines.filter((line) => !before.has(line.orderItemId));
    if (added.length > 0) {
      await this.prisma.folieShopShipmentLine.createMany({
        data: added.map(({ orderItemId, pieces }) => ({ shipmentId, orderItemId, pieces })),
      });
    }
    for (const { orderItemId, pieces } of lines) {
      const stored = before.get(orderItemId);
      if (stored !== undefined && stored !== pieces) {
        await this.prisma.folieShopShipmentLine.update({
          where: { shipmentId_orderItemId: { shipmentId, orderItemId } },
          data: { pieces },
        });
      }
    }
  }
}
