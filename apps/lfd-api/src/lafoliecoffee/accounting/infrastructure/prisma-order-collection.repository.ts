import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { OrderCollection } from "../domain/entities/order-collection.js";
import { OrderCollectionRepository } from "../domain/ports/order-collection.repository.js";
import { Clock } from "../../../platform/time/clock.js";
import { billableSinceWhere } from "./billable-order-criterion.js";
import { orderCollectionColumns, toOrderCollectionState } from "./order-collection.mapper.js";

/** Adaptateur d'écriture des états d'encaissement : un lot s'écrit en une requête. */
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

  /**
   * Une seule requête, quel que soit le nombre de bons : un lot de fin de mois
   * en porte plus d'un millier, et un aller-retour par bon ferait expirer la
   * transaction.
   */
  async saveAll(collections: readonly OrderCollection[]): Promise<void> {
    if (collections.length === 0) {
      return;
    }
    const rows = collections.map((collection) => {
      const state = collection.toPersistence();
      return { orderId: state.orderId, ...orderCollectionColumns(state) };
    });
    await this.prisma.$executeRaw`
      INSERT INTO "public"."order_collection" ("order_id", "state", "batch_id", "line_rank",
        "exclusion_reason", "amount_cents", "settled_note", "settled_by_staff_id",
        "bank_transfer_id", "updated_at")
      SELECT d."orderId", d."state"::"public"."OrderCollectionState", d."batchId", d."lineRank",
             d."exclusionReason"::"public"."CollectionExclusionReason", d."amountCents",
             d."settledNote", d."settledByStaffId", d."bankTransferId", d."updatedAt"
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS d(
        "orderId" text, "state" text, "batchId" text, "lineRank" int, "exclusionReason" text,
        "amountCents" int, "settledNote" text, "settledByStaffId" text, "bankTransferId" text,
        "updatedAt" timestamptz)
      ON CONFLICT ("order_id") DO UPDATE
      SET "state" = EXCLUDED."state", "batch_id" = EXCLUDED."batch_id",
          "line_rank" = EXCLUDED."line_rank", "exclusion_reason" = EXCLUDED."exclusion_reason",
          "amount_cents" = EXCLUDED."amount_cents", "settled_note" = EXCLUDED."settled_note",
          "settled_by_staff_id" = EXCLUDED."settled_by_staff_id",
          "bank_transfer_id" = EXCLUDED."bank_transfer_id", "updated_at" = EXCLUDED."updated_at"`;
  }
}
