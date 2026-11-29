import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  AdjustmentProposalsReader,
  type ProposalsFilter,
  type ProposalsPage,
} from "../domain/ports/adjustment-proposals.reader.js";
import { PROPOSAL_SELECT, proposalStateOf } from "./adjustment-proposal.mapper.js";

/** La liste des propositions, comptée et paginée en base. */
@Injectable()
export class PrismaAdjustmentProposalsReader extends AdjustmentProposalsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async page(filter: ProposalsFilter): Promise<ProposalsPage> {
    const where = {
      ...(filter.status === null ? {} : { status: filter.status }),
      ...(filter.proposedByStaffId === null ? {} : { proposedByStaffId: filter.proposedByStaffId }),
    };
    // Séquentiel : deux lectures, pas une transaction.
    const total = await this.prisma.accountingAdjustmentProposal.count({ where });
    const rows = await this.prisma.accountingAdjustmentProposal.findMany({
      where,
      select: PROPOSAL_SELECT,
      orderBy: [{ proposedAt: "desc" }, { id: "desc" }],
      skip: (filter.page - 1) * filter.pageSize,
      take: filter.pageSize,
    });
    return { proposals: rows.map(proposalStateOf), total };
  }
}
