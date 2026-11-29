import { Injectable } from "@nestjs/common";

import { violatedConstraint } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { AdjustmentProposal } from "../domain/entities/adjustment-proposal.js";
import {
  ProposalAlreadyPendingError,
  ProposalDecidedConcurrentlyError,
} from "../domain/errors/proposal-errors.js";
import { AdjustmentProposalRepository } from "../domain/ports/adjustment-proposal.repository.js";
import {
  PROPOSAL_SELECT,
  proposalStateOf,
  transitionColumnsOf,
} from "./adjustment-proposal.mapper.js";

/** L'index partiel posé en SQL : une seule proposition vivante par commande. */
const LIVE_UNIQUE = "accounting_adjustment_proposal_live_unique";

/**
 * Les propositions, par le client de la transaction ambiante. Une transition
 * s'écrit `WHERE status = <état lu>` : zéro ligne écrite, c'est qu'un autre
 * geste est passé, et rien n'est réécrit.
 */
@Injectable()
export class PrismaAdjustmentProposalRepository extends AdjustmentProposalRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(proposal: AdjustmentProposal): Promise<void> {
    const state = proposal.toSnapshot();
    try {
      await this.prisma.accountingAdjustmentProposal.create({
        data: {
          id: state.id,
          orderId: state.orderId,
          orderReference: state.orderReference,
          gesture: state.act.gesture,
          payload: { ...state.act.payload },
          seen: { ...state.act.seen },
          reasonCode: state.reasonCode,
          reason: state.reasonText,
          proposedByStaffId: state.proposedByStaffId,
          proposedAt: state.proposedAt,
          intentKey: state.intentKey,
          ...transitionColumnsOf(state),
        },
      });
    } catch (error) {
      if (violatedConstraint(error) === LIVE_UNIQUE) {
        throw new ProposalAlreadyPendingError(state.orderReference);
      }
      throw error;
    }
  }

  async load(proposalId: string): Promise<AdjustmentProposal | null> {
    const row = await this.prisma.accountingAdjustmentProposal.findUnique({
      where: { id: proposalId },
      select: PROPOSAL_SELECT,
    });
    return row === null ? null : AdjustmentProposal.rehydrate(proposalStateOf(row));
  }

  async lockAndLoad(proposalId: string): Promise<AdjustmentProposal | null> {
    await this.prisma.$queryRaw`
      SELECT "id" FROM "public"."accounting_adjustment_proposal" WHERE "id" = ${proposalId} FOR UPDATE`;
    return this.load(proposalId);
  }

  async save(proposal: AdjustmentProposal): Promise<void> {
    const origin = proposal.origin;
    if (origin === null) {
      await this.add(proposal);
      return;
    }
    const { count } = await this.prisma.accountingAdjustmentProposal.updateMany({
      where: { id: proposal.id, status: origin },
      data: transitionColumnsOf(proposal.toSnapshot()),
    });
    if (count === 0) {
      throw new ProposalDecidedConcurrentlyError();
    }
  }
}
