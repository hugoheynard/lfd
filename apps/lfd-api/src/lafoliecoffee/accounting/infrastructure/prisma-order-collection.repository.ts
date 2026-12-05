import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { OrderCollection } from "../domain/entities/order-collection.js";
import { OrderCollectionRepository } from "../domain/ports/order-collection.repository.js";
import { Clock } from "../../../platform/time/clock.js";
import { billableSinceWhere } from "./billable-order-criterion.js";
import { orderCollectionColumns, toOrderCollectionState } from "./order-collection.mapper.js";

/** Adaptateur d'écriture des états d'encaissement — un `upsert` par commande. */
@Injectable()
export class PrismaOrderCollectionRepository extends OrderCollectionRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async load(orderId: string): Promise<OrderCollection | null> {
    const floor = await this.prisma.collectionFloor.findFirst({ where: { id: true } });
    if (floor === null) {
      return null;
    }
    const order = await this.prisma.order.findFirst({
      where: { ...billableSinceWhere(floor.floorAt), id: orderId },
      select: { id: true, billableTotalCents: true },
    });
    // L'assiette exige le solde posé : jamais encaissé avant (plan E6c2, § 0).
    if (order?.billableTotalCents == null) {
      return null;
    }
    const row = await this.prisma.orderCollection.findUnique({ where: { orderId } });
    if (row !== null) {
      return OrderCollection.rehydrate(toOrderCollectionState(row));
    }
    // Sans ligne, un bon à montant facturable nul n'a rien à régler : tout
    // geste d'argent le refuse par `NothingDueOrderError`, avant d'écrire.
    return order.billableTotalCents === 0
      ? OrderCollection.nothingDue(order.id, this.clock.now())
      : OrderCollection.due(order.id, order.billableTotalCents, this.clock.now());
  }

  async ofOrder(orderId: string): Promise<OrderCollection | null> {
    const row = await this.prisma.orderCollection.findUnique({ where: { orderId } });
    return row === null ? null : OrderCollection.rehydrate(toOrderCollectionState(row));
  }

  async ofBatch(batchId: string): Promise<readonly OrderCollection[]> {
    const rows = await this.prisma.orderCollection.findMany({
      where: { batchId },
      orderBy: { orderId: "asc" },
    });
    return rows.map((row) => OrderCollection.rehydrate(toOrderCollectionState(row)));
  }

  async ofLine(batchId: string, rank: number): Promise<readonly OrderCollection[]> {
    const rows = await this.prisma.orderCollection.findMany({
      where: { batchId, lineRank: rank },
      orderBy: { orderId: "asc" },
    });
    return rows.map((row) => OrderCollection.rehydrate(toOrderCollectionState(row)));
  }

  async saveAll(collections: readonly OrderCollection[]): Promise<void> {
    for (const collection of collections) {
      const state = collection.toPersistence();
      const columns = orderCollectionColumns(state);
      await this.prisma.orderCollection.upsert({
        where: { orderId: state.orderId },
        create: { orderId: state.orderId, ...columns },
        update: columns,
      });
    }
  }
}
