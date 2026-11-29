import type { AdjustmentProposalsView, AdjustmentProposalView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  StaffAuthorDirectory,
  type StaffAuthors,
} from "../../../../../staff/directory/domain/staff-author-directory.js";
import type { AdjustmentProposalState } from "../../domain/entities/adjustment-proposal.js";
import { AdjustmentProposalsReader } from "../../domain/ports/adjustment-proposals.reader.js";
import { AdjustmentGestureExecutors } from "../gestures/adjustment-gesture-executors.js";
import { ListAdjustmentProposalsQuery } from "./list-adjustment-proposals.query.js";

/**
 * **Les propositions**, une page : le geste relu par son exécuteur (ce que
 * l'écran montre de l'avant et de l'après), l'auteur et qui a décidé nommés
 * en une lecture de l'annuaire pour toute la page.
 */
@QueryHandler(ListAdjustmentProposalsQuery)
export class ListAdjustmentProposalsHandler implements IQueryHandler<
  ListAdjustmentProposalsQuery,
  AdjustmentProposalsView
> {
  constructor(
    private readonly reader: AdjustmentProposalsReader,
    private readonly executors: AdjustmentGestureExecutors,
    private readonly authors: StaffAuthorDirectory,
  ) {}

  async execute(query: ListAdjustmentProposalsQuery): Promise<AdjustmentProposalsView> {
    const page = await this.reader.page({
      status: query.status,
      proposedByStaffId: query.mine ? query.staffUserId : null,
      page: query.page,
      pageSize: query.pageSize,
    });
    const authors = await this.authors.identify(
      page.proposals.flatMap((proposal) => [
        proposal.proposedByStaffId,
        proposal.decision?.byStaffId ?? null,
      ]),
    );
    return {
      proposals: page.proposals.map((proposal) => this.viewOf(proposal, query, authors)),
      total: page.total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  private viewOf(
    state: AdjustmentProposalState,
    query: ListAdjustmentProposalsQuery,
    authors: StaffAuthors,
  ): AdjustmentProposalView {
    const executor = this.executors.of(state.act.gesture);
    const decidedBy = state.decision?.byStaffId ?? null;
    return {
      id: state.id,
      orderId: state.orderId,
      orderReference: state.orderReference,
      act: executor.actViewOf(
        executor.readPayload(state.act.payload),
        executor.readSeen(state.act.seen),
      ),
      reason: state.reasonText,
      status: state.status,
      proposedByStaffId: state.proposedByStaffId,
      proposedByName: authors.nameOf(state.proposedByStaffId),
      proposedAt: state.proposedAt.toISOString(),
      mine: state.proposedByStaffId === query.staffUserId,
      executingSince: state.execution?.since.toISOString() ?? null,
      decidedByStaffId: decidedBy,
      decidedByName: authors.nameOf(decidedBy),
      decidedAt: state.decision?.at.toISOString() ?? null,
      decisionNote: state.decision?.note ?? null,
      failureMessage: state.decision?.failureMessage ?? null,
      adjustmentId: state.adjustmentId,
      result: state.result,
    };
  }
}
