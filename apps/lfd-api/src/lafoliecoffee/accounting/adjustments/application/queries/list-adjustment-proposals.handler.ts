import type { AdjustmentProposalsView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../../staff/directory/domain/staff-author-directory.js";
import { OrderPayerNameReader } from "../../../../orders/domain/ports/order-payer-name.reader.js";
import { AdjustmentProposalsReader } from "../../domain/ports/adjustment-proposals.reader.js";
import { AdjustmentGestureExecutors } from "../gestures/adjustment-gesture-executors.js";
import { adjustmentProposalViewOf } from "./adjustment-proposal.view.js";
import { ListAdjustmentProposalsQuery } from "./list-adjustment-proposals.query.js";

/**
 * **Les propositions**, une page : le geste relu par son exécuteur (ce que
 * l'écran montre de l'avant et de l'après, le libellé du motif), l'auteur et
 * qui a décidé nommés en une lecture de l'annuaire, et qui paie chaque
 * commande en une lecture du commerce — jamais une par proposition.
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
    private readonly payers: OrderPayerNameReader,
  ) {}

  async execute(query: ListAdjustmentProposalsQuery): Promise<AdjustmentProposalsView> {
    const page = await this.reader.page({
      status: query.status,
      proposedByStaffId: query.mine ? query.staffUserId : null,
      page: query.page,
      pageSize: query.pageSize,
    });
    const [authors, payerNames] = await Promise.all([
      this.authors.identify(
        page.proposals.flatMap((proposal) => [
          proposal.proposedByStaffId,
          proposal.decision?.byStaffId ?? null,
        ]),
      ),
      this.payers.payerNamesOf([...new Set(page.proposals.map((proposal) => proposal.orderId))]),
    ]);
    const names = { staffUserId: query.staffUserId, authors, payerNames };
    return {
      proposals: page.proposals.map((proposal) =>
        adjustmentProposalViewOf(proposal, this.executors.of(proposal.act.gesture), names),
      ),
      total: page.total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
}
