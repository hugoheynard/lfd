import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  GestureSupplementHistoryReader,
  type PastGestureSupplement,
} from "../domain/ports/gesture-supplement-history.reader.js";
import { isMovedToNote, MOVED_TO_NOTE, MOVED_TO_NOTE_SELECT } from "./moved-gesture-order.js";
import {
  GESTURE_SUPPLEMENT_SELECT,
  gestureSupplementOf,
  VOID_STATUSES,
} from "./prisma-gesture-supplements.reader.js";
import { GESTURE_SUPPLEMENT_KIND } from "./substitution-of-supplement.select.js";

/** L'adaptateur de {@link GestureSupplementHistoryReader} : les compléments vivants, et les ramenés. */
@Injectable()
export class PrismaGestureSupplementHistoryReader extends GestureSupplementHistoryReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async historyOf(originOrderIds: readonly string[]): Promise<readonly PastGestureSupplement[]> {
    if (originOrderIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.orderSupplement.findMany({
      where: {
        originOrderId: { in: [...originOrderIds] },
        kind: GESTURE_SUPPLEMENT_KIND,
        order: { OR: [{ status: { notIn: [...VOID_STATUSES] } }, MOVED_TO_NOTE] },
      },
      orderBy: { recordedAt: "asc" },
      select: {
        ...GESTURE_SUPPLEMENT_SELECT,
        order: {
          select: {
            ...GESTURE_SUPPLEMENT_SELECT.order.select,
            ...MOVED_TO_NOTE_SELECT,
            cancelledAt: true,
          },
        },
      },
    });
    return rows.map((row) => ({
      ...gestureSupplementOf(row),
      movedToNoteAt: isMovedToNote(row.order) ? row.order.cancelledAt : null,
    }));
  }
}
