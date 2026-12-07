import type {
  AdjustmentProposalStatus,
  AdminAdjustmentTrailEntry,
  AdminAdjustmentTrailState,
} from "@lfd/contracts";

import type { StaffAuthors } from "../../../../staff/directory/domain/staff-author-directory.js";
import type {
  DraftTrailRecord,
  LedgerTrailRecord,
  OrderAdjustmentTrailRecord,
  ProposalTrailRecord,
} from "../../../accounting/adjustments/domain/ports/order-adjustment-trail.reader.js";

/**
 * Le sort d'une proposition, dit à la fiche : en attente tant qu'aucune
 * validation n'a abouti (`executing` est une validation en cours, pas une
 * issue), sinon son issue.
 */
const STATE_OF_STATUS: Readonly<Record<AdjustmentProposalStatus, AdminAdjustmentTrailState>> = {
  pending: "pending",
  executing: "pending",
  approved: "done",
  rejected: "rejected",
  withdrawn: "withdrawn",
  failed: "failed",
};

/** Qui a fait, proposé, décidé ou saisi : l'annuaire les nomme en une lecture. */
export function adjustmentTrailAuthorsOf(record: OrderAdjustmentTrailRecord): readonly string[] {
  return [
    ...record.ledger.flatMap((row) =>
      row.approvedByStaffId === null ? [row.staffUserId] : [row.staffUserId, row.approvedByStaffId],
    ),
    ...record.proposals.flatMap((proposal) =>
      proposal.decidedByStaffId === null
        ? [proposal.proposedByStaffId]
        : [proposal.proposedByStaffId, proposal.decidedByStaffId],
    ),
    ...record.drafts.map((draft) => draft.updatedByStaffId),
  ];
}

/**
 * **Le fil des rattrapages de la commande**, du plus ancien au plus récent
 * (`le-pointage-et-les-rattrapages.md`, « Tous les rattrapages sur la fiche
 * de commande »).
 *
 * Un geste n'y paraît qu'une fois. Un geste validé à deux laisse deux
 * lignes : sa proposition, passée `approved`, et la trace que la validation
 * écrit au registre avec son `proposal_id` (le CHECK exige la trace d'une
 * proposition validée, et le registre n'a qu'une ligne par proposition). La
 * proposition raconte tout — qui a proposé, quand, qui a validé, quand —,
 * le registre n'y ajoute rien : une ligne du registre qui porte une
 * proposition lue est donc omise, et le geste se dit par sa proposition. Une
 * ligne du registre dont la proposition ne serait pas lue reste, faite.
 *
 * Un brouillon ouvert se dit à sa dernière saisie : un brouillon proposé se
 * lit par sa proposition, un abandonné n'a rien fait, et l'adaptateur ne rend
 * que les ouverts.
 */
export function adjustmentTrailViewOf(
  record: OrderAdjustmentTrailRecord,
  staff: StaffAuthors,
): readonly AdminAdjustmentTrailEntry[] {
  const proposalIds = new Set(record.proposals.map((proposal) => proposal.id));
  const ledger = record.ledger.filter(
    (row) => row.proposalId === null || !proposalIds.has(row.proposalId),
  );
  const timed = [
    ...ledger.map((row) => ledgerEntryOf(row, staff)),
    ...record.proposals.map((proposal) => proposalEntryOf(proposal, staff)),
    ...record.drafts.map((draft) => draftEntryOf(draft, staff)),
  ];
  return timed
    .sort((left, right) => left.at.getTime() - right.at.getTime())
    .map(({ entry }) => entry);
}

interface TimedEntry {
  readonly at: Date;
  readonly entry: AdminAdjustmentTrailEntry;
}

function ledgerEntryOf(row: LedgerTrailRecord, staff: StaffAuthors): TimedEntry {
  const approved = row.approvedByStaffId !== null;
  return {
    at: row.recordedAt,
    entry: {
      kind: row.gesture,
      state: "done",
      at: row.recordedAt.toISOString(),
      byName: staff.nameOf(row.staffUserId),
      reason: row.reason,
      decidedByName: approved ? staff.nameOf(row.approvedByStaffId) : null,
      decidedAt: approved ? row.recordedAt.toISOString() : null,
      refusal: null,
    },
  };
}

function proposalEntryOf(proposal: ProposalTrailRecord, staff: StaffAuthors): TimedEntry {
  return {
    at: proposal.proposedAt,
    entry: {
      kind: proposal.gesture,
      state: STATE_OF_STATUS[proposal.status],
      at: proposal.proposedAt.toISOString(),
      byName: staff.nameOf(proposal.proposedByStaffId),
      reason: proposal.reason,
      decidedByName: staff.nameOf(proposal.decidedByStaffId),
      decidedAt: proposal.decidedAt?.toISOString() ?? null,
      refusal: proposal.decisionNote ?? proposal.failureMessage,
    },
  };
}

function draftEntryOf(draft: DraftTrailRecord, staff: StaffAuthors): TimedEntry {
  return {
    at: draft.updatedAt,
    entry: {
      kind: draft.gesture,
      state: "draft",
      at: draft.updatedAt.toISOString(),
      byName: staff.nameOf(draft.updatedByStaffId),
      reason: draft.reason,
      decidedByName: null,
      decidedAt: null,
      refusal: null,
    },
  };
}
