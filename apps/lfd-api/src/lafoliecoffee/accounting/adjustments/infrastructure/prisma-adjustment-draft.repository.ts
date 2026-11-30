import { Injectable } from "@nestjs/common";

import { violatedConstraint } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  AdjustmentDraft,
  type AdjustmentDraftGesture,
} from "../domain/entities/adjustment-draft.js";
import { DraftChangedConcurrentlyError } from "../domain/errors/draft-errors.js";
import { AdjustmentDraftRepository } from "../domain/ports/adjustment-draft.repository.js";
import { DRAFT_SELECT, draftColumnsOf, draftStateOf } from "./adjustment-draft.mapper.js";

/** L'index partiel posé en SQL : un brouillon ouvert par commande et par geste. */
const OPEN_UNIQUE = "accounting_adjustment_draft_open_unique";

/**
 * Les brouillons, par le client de la transaction ambiante. Une lecture
 * verrouille d'abord la ligne (`FOR UPDATE`), puis la relit ; une transition
 * s'écrit `WHERE status = <lu> AND revision = <lue>` : zéro ligne écrite,
 * c'est qu'un autre poste est passé, et rien n'est réécrit.
 */
@Injectable()
export class PrismaAdjustmentDraftRepository extends AdjustmentDraftRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lockOpen(
    orderId: string,
    gesture: AdjustmentDraftGesture,
  ): Promise<AdjustmentDraft | null> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "public"."accounting_adjustment_draft"
      WHERE "order_id" = ${orderId} AND "gesture" = ${gesture} AND "status" = 'open'
      FOR UPDATE`;
    const id = rows[0]?.id;
    return id === undefined ? null : this.loadById(id);
  }

  async lockAndLoad(draftId: string): Promise<AdjustmentDraft | null> {
    await this.prisma.$queryRaw`
      SELECT "id" FROM "public"."accounting_adjustment_draft" WHERE "id" = ${draftId} FOR UPDATE`;
    return this.loadById(draftId);
  }

  async lockProposedFor(proposalId: string): Promise<AdjustmentDraft | null> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "public"."accounting_adjustment_draft"
      WHERE "proposal_id" = ${proposalId} AND "status" = 'proposed'
      FOR UPDATE`;
    const id = rows[0]?.id;
    return id === undefined ? null : this.loadById(id);
  }

  async hasOpen(orderId: string, gesture: AdjustmentDraftGesture): Promise<boolean> {
    const count = await this.prisma.accountingAdjustmentDraft.count({
      where: { orderId, gesture, status: "open" },
    });
    return count > 0;
  }

  async save(draft: AdjustmentDraft): Promise<void> {
    if (!draft.changed) {
      return;
    }
    const origin = draft.origin;
    const state = draft.toSnapshot();
    if (origin === null) {
      await this.insert(draft);
      return;
    }
    try {
      const { count } = await this.prisma.accountingAdjustmentDraft.updateMany({
        where: { id: state.id, status: origin.status, revision: origin.revision },
        data: draftColumnsOf(state),
      });
      if (count === 0) {
        throw new DraftChangedConcurrentlyError();
      }
    } catch (error) {
      throw translated(error);
    }
  }

  private async insert(draft: AdjustmentDraft): Promise<void> {
    const state = draft.toSnapshot();
    try {
      await this.prisma.accountingAdjustmentDraft.create({
        data: {
          id: state.id,
          orderId: state.orderId,
          gesture: state.gesture,
          noteContentVersion: state.noteContentVersion,
          ...draftColumnsOf(state),
        },
      });
    } catch (error) {
      throw translated(error);
    }
  }

  private async loadById(draftId: string): Promise<AdjustmentDraft | null> {
    const row = await this.prisma.accountingAdjustmentDraft.findUnique({
      where: { id: draftId },
      select: DRAFT_SELECT,
    });
    return row === null ? null : AdjustmentDraft.rehydrate(draftStateOf(row));
  }
}

/** Un second brouillon ouvert par un autre poste entre la lecture et l'écriture : le même conflit. */
function translated(error: unknown): unknown {
  return violatedConstraint(error) === OPEN_UNIQUE ? new DraftChangedConcurrentlyError() : error;
}
