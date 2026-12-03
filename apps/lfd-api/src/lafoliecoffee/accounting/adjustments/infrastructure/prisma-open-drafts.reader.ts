import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type {
  AdjustmentDraftGesture,
  AdjustmentDraftState,
} from "../domain/entities/adjustment-draft.js";
import { OpenDraftsReader } from "../domain/ports/open-drafts.reader.js";
import { DRAFT_SELECT, draftStateOf } from "./adjustment-draft.mapper.js";

/** Les brouillons ouverts de ces commandes pour ces gestes, en une lecture simple, sans verrou. */
@Injectable()
export class PrismaOpenDraftsReader extends OpenDraftsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async openAmong(
    orderIds: readonly string[],
    gestures: readonly AdjustmentDraftGesture[],
  ): Promise<readonly AdjustmentDraftState[]> {
    if (orderIds.length === 0 || gestures.length === 0) {
      return [];
    }
    const rows = await this.prisma.accountingAdjustmentDraft.findMany({
      where: { orderId: { in: [...orderIds] }, gesture: { in: [...gestures] }, status: "open" },
      select: DRAFT_SELECT,
    });
    return rows.map(draftStateOf);
  }
}
