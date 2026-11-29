import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { OrderPointage } from "../domain/entities/order-pointage.js";
import { PointageAlreadyRetractedError } from "../domain/errors/pointage-errors.js";
import { OrderPointageRepository } from "../domain/ports/order-pointage.repository.js";

const POINTAGE_SELECT = {
  id: true,
  orderId: true,
  orderReference: true,
  pointedAt: true,
  pointedByStaffId: true,
  note: true,
  intentKey: true,
} as const;

/**
 * Les pointages, par le client de la transaction ambiante. Une ligne s'ajoute ;
 * la seule écriture admise sur une ligne existante est son retrait, une fois
 * (déclencheur `order_pointage_append_only`). Deux pointages vivants pour une
 * même commande heurtent l'index partiel : l'appelant les a déjà écartés sous
 * le verrou des lignes `orders`.
 */
@Injectable()
export class PrismaOrderPointageRepository extends OrderPointageRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async liveOf(orderIds: readonly string[]): Promise<readonly OrderPointage[]> {
    if (orderIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.orderPointage.findMany({
      where: { orderId: { in: [...orderIds] }, retractedAt: null },
      select: POINTAGE_SELECT,
    });
    return rows.map((row) =>
      OrderPointage.rehydrate({
        id: row.id,
        orderId: row.orderId,
        orderReference: row.orderReference,
        pointedAt: row.pointedAt,
        pointedByStaffId: row.pointedByStaffId,
        note: row.note,
        intentKey: row.intentKey,
        retraction: null,
      }),
    );
  }

  async add(pointages: readonly OrderPointage[]): Promise<void> {
    if (pointages.length === 0) {
      return;
    }
    await this.prisma.orderPointage.createMany({
      data: pointages.map((pointage) => {
        const state = pointage.toSnapshot();
        return {
          id: state.id,
          orderId: state.orderId,
          orderReference: state.orderReference,
          pointedAt: state.pointedAt,
          pointedByStaffId: state.pointedByStaffId,
          note: state.note,
          intentKey: state.intentKey,
        };
      }),
    });
  }

  async saveRetraction(pointage: OrderPointage): Promise<void> {
    const { retraction } = pointage;
    if (retraction === null) {
      return;
    }
    // Conditionné sur « encore vivant » : un retrait concurrent ne s'écrase pas.
    const { count } = await this.prisma.orderPointage.updateMany({
      where: { id: pointage.id, retractedAt: null },
      data: {
        retractedAt: retraction.at,
        retractedByStaffId: retraction.byStaffId,
        retractionCause: retraction.cause,
      },
    });
    if (count === 0) {
      throw new PointageAlreadyRetractedError(pointage.orderReference);
    }
  }
}
