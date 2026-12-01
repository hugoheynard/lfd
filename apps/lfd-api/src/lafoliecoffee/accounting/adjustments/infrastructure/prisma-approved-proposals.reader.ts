import { substitutionStoredPayloadSchema, type SubstitutionReadPricing } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import type { Prisma } from "../../../../platform/database/client/client.js";
import {
  ApprovedProposalsReader,
  type ApprovedProposalRecord,
} from "../domain/ports/approved-proposals.reader.js";

/** Le statut d'une proposition validée (CHECK `accounting_adjustment_proposal_status_known`). */
const APPROVED = "approved";
/** Le geste dont la proposition porte un prix choisi. */
const SUBSTITUTION = "substitution";

/** Le prix rangé d'un remplacement ne se relit pas : la fiche ne l'invente pas. */
class ProposalPricingUnreadableError extends TechnicalError {
  constructor(proposalId: string, cause: unknown) {
    super(
      "accounting.proposal.pricing_unreadable",
      `Le prix choisi du remplacement de la proposition ${proposalId} ne se relit pas : ` +
        "le rattrapage n'est pas affiché. Signalez-le à l'équipe technique.",
      cause,
    );
  }
}

/**
 * L'adaptateur de {@link ApprovedProposalsReader} : une lecture de
 * `accounting_adjustment_proposal`. Le prix d'un remplacement se relit par le
 * schéma du geste — une proposition d'avant le choix se lit `legacy_ceiling`.
 */
@Injectable()
export class PrismaApprovedProposalsReader extends ApprovedProposalsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async approvedOf(
    proposalIds: readonly string[],
  ): Promise<ReadonlyMap<string, ApprovedProposalRecord>> {
    if (proposalIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.accountingAdjustmentProposal.findMany({
      where: { id: { in: [...proposalIds] }, status: APPROVED },
      select: {
        id: true,
        gesture: true,
        payload: true,
        proposedByStaffId: true,
        proposedAt: true,
        decidedByStaffId: true,
        decidedAt: true,
      },
    });
    const approved = new Map<string, ApprovedProposalRecord>();
    for (const row of rows) {
      // Le CHECK exige qui et quand sur une proposition décidée.
      if (row.decidedByStaffId === null || row.decidedAt === null) {
        continue;
      }
      approved.set(row.id, {
        proposalId: row.id,
        proposedByStaffId: row.proposedByStaffId,
        proposedAt: row.proposedAt,
        approvedByStaffId: row.decidedByStaffId,
        approvedAt: row.decidedAt,
        pricing: row.gesture === SUBSTITUTION ? pricingOf(row.id, row.payload) : null,
      });
    }
    return approved;
  }
}

/** @throws {ProposalPricingUnreadableError} la proposition rangée ne se relit pas. */
function pricingOf(proposalId: string, payload: Prisma.JsonValue): SubstitutionReadPricing {
  const parsed = substitutionStoredPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ProposalPricingUnreadableError(proposalId, parsed.error);
  }
  return parsed.data.pricing;
}
