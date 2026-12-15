import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  OrderCorrectionsReader,
  type OrderCorrectionRecord,
} from "../domain/ports/order-corrections.reader.js";
import { correctedGesturesOf } from "./delivered-correction-gestures.column.js";
import { correctedDepartingOf } from "./delivered-correction.rows.js";

/**
 * L'adaptateur de {@link OrderCorrectionsReader} : une lecture de
 * `delivery_note_correction`, par le client routé — dans l'unité de
 * l'appelant s'il en tient une (le gardien des versions fige le bon rectifié
 * dans la transaction qui écrit la correction).
 */
@Injectable()
export class PrismaOrderCorrectionsReader extends OrderCorrectionsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async correctionsOf(orderIds: readonly string[]): Promise<readonly OrderCorrectionRecord[]> {
    if (orderIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.deliveryNoteCorrection.findMany({
      where: { orderId: { in: [...orderIds] } },
      orderBy: { recordedAt: "asc" },
      select: {
        orderId: true,
        reason: true,
        recordedAt: true,
        recordedByStaffId: true,
        proposalId: true,
        replacedAt: true,
        departing: true,
        gestures: true,
      },
    });
    return rows.map(({ replacedAt, departing, gestures: column, ...row }) => {
      const gestures = correctedGesturesOf(row.orderId, column);
      return {
        ...row,
        current: replacedAt === null,
        departing: correctedDepartingOf(row.orderId, departing),
        ...(gestures.length === 0 ? {} : { gestures }),
      };
    });
  }
}
