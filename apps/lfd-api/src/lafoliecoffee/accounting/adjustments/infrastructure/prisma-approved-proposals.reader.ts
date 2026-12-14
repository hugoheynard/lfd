import {
  deliveredReviewInputSchema,
  substitutionStoredPayloadSchema,
  type SubstitutionReadPricing,
} from "@lfd/contracts";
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
/** La revue du bon remis : elle porte un prix choisi quand elle remplace. */
const DELIVERED_REVIEW = "delivered_review";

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
        pricing: pricingOfGesture(row.id, row.gesture, row.payload),
      });
    }
    return approved;
  }
}

/** Le prix choisi d'un geste qui remplace ; `null` pour un autre, ou une revue sans remplacement repris. */
function pricingOfGesture(
  proposalId: string,
  gesture: string,
  payload: Prisma.JsonValue,
): SubstitutionReadPricing | null {
  if (gesture === SUBSTITUTION) {
    return pricingOf(proposalId, payload);
  }
  if (gesture !== DELIVERED_REVIEW) {
    return null;
  }
  const parsed = deliveredReviewInputSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ProposalPricingUnreadableError(proposalId, parsed.error);
  }
  const { replacements, replacementPricing } = parsed.data;
  // Seul un remplacement REPRIS pose une cible : des remplaçants d'articles
  // laissés au client ne ramènent rien au prix d'origine. Chaque repris porte
  // son prix, ou celui de la revue ; un seul « au prix d'origine » fige la
  // base. `offered` est refusé avant toute proposition : il ne fige rien.
  const takenBack = replacements
    .filter((line) => !line.originalKept)
    .map((line) => line.pricing ?? replacementPricing);
  if (takenBack.length === 0 || replacementPricing === "offered") {
    return null;
  }
  return takenBack.includes("as_ordered") ? "as_ordered" : "replacement";
}

/** @throws {ProposalPricingUnreadableError} la proposition rangée ne se relit pas. */
function pricingOf(proposalId: string, payload: Prisma.JsonValue): SubstitutionReadPricing {
  const parsed = substitutionStoredPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ProposalPricingUnreadableError(proposalId, parsed.error);
  }
  return parsed.data.pricing;
}
