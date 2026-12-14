import {
  ADJUSTMENT_DRAFT_GESTURES,
  ADJUSTMENT_PROPOSAL_GESTURES,
  ADJUSTMENT_PROPOSAL_STATUSES,
  DELIVERED_CORRECTION_REASON_LABELS,
  DELIVERED_REVIEW_REASON_LABELS,
  DELIVERED_SUPPLEMENT_REASON_LABELS,
  OBSERVED_CANCELLATION_CAUSE_LABELS,
  SUBSTITUTION_REASON_LABELS,
  type AdjustmentProposalGesture,
} from "@lfd/contracts";

import { CorruptedRecordError, isJsonRecord } from "../../../../platform/database/json-columns.js";
import type { AdjustmentGesture } from "../domain/entities/accounting-adjustment.js";
import type {
  DraftTrailRecord,
  LedgerTrailRecord,
  ProposalTrailRecord,
} from "../domain/ports/order-adjustment-trail.reader.js";

/** Le séparateur des motifs tracés, « Libellé — texte ». */
const SEPARATOR = " — ";

/** Les gestes du CHECK `accounting_adjustment_gesture_known`. */
const LEDGER_GESTURES: readonly AdjustmentGesture[] = [
  "handover_recorded",
  "stop_handed_over",
  "stop_already_handed_over",
  "stop_brought_back",
  "stop_order_cancelled",
  "observed_cancellation",
  "delivered_correction",
  "supplement",
  "substitution",
  "delivered_review",
];

/** Les libellés des motifs, par geste proposé : chaque geste a sa liste (CHECK). */
const REASON_LABELS: Readonly<Record<AdjustmentProposalGesture, Readonly<Record<string, string>>>> =
  {
    observed_cancellation: OBSERVED_CANCELLATION_CAUSE_LABELS,
    delivered_correction: DELIVERED_CORRECTION_REASON_LABELS,
    supplement: DELIVERED_SUPPLEMENT_REASON_LABELS,
    substitution: SUBSTITUTION_REASON_LABELS,
    delivered_review: DELIVERED_REVIEW_REASON_LABELS,
  };

export const LEDGER_TRAIL_SELECT = {
  id: true,
  gesture: true,
  reason: true,
  staffUserId: true,
  recordedAt: true,
  proposalId: true,
  approvedByStaffId: true,
} as const;

export const PROPOSAL_TRAIL_SELECT = {
  id: true,
  gesture: true,
  status: true,
  reasonCode: true,
  reason: true,
  proposedByStaffId: true,
  proposedAt: true,
  decidedByStaffId: true,
  decidedAt: true,
  decisionNote: true,
  failureMessage: true,
} as const;

export const DRAFT_TRAIL_SELECT = {
  id: true,
  gesture: true,
  payload: true,
  updatedByStaffId: true,
  updatedAt: true,
} as const;

/** Une ligne lue par {@link LEDGER_TRAIL_SELECT}. */
export interface LedgerTrailRow extends Omit<LedgerTrailRecord, "gesture"> {
  readonly gesture: string;
}

/** Une ligne lue par {@link PROPOSAL_TRAIL_SELECT}. */
export interface ProposalTrailRow extends Omit<
  ProposalTrailRecord,
  "gesture" | "status" | "reason"
> {
  readonly gesture: string;
  readonly status: string;
  readonly reasonCode: string;
  readonly reason: string;
}

/** Une ligne lue par {@link DRAFT_TRAIL_SELECT}. `payload` reste du JSON non typé. */
export interface DraftTrailRow extends Omit<DraftTrailRecord, "gesture" | "reason"> {
  readonly gesture: string;
  readonly payload: unknown;
}

export function ledgerTrailOf(row: LedgerTrailRow): LedgerTrailRecord {
  return { ...row, gesture: oneOf(LEDGER_GESTURES, row.gesture, "accounting_adjustment.gesture") };
}

/** @throws {CorruptedRecordError} un geste, un sort ou un motif hors des listes du CHECK. */
export function proposalTrailOf(row: ProposalTrailRow): ProposalTrailRecord {
  const field = "accounting_adjustment_proposal";
  const gesture = oneOf(ADJUSTMENT_PROPOSAL_GESTURES, row.gesture, `${field}.gesture`);
  const label = labelOf(gesture, row.reasonCode);
  if (label === null) {
    throw new CorruptedRecordError(`${field}.reason_code`);
  }
  return {
    id: row.id,
    gesture,
    status: oneOf(ADJUSTMENT_PROPOSAL_STATUSES, row.status, `${field}.status`),
    reason: sentenceOf(label, row.reason),
    proposedByStaffId: row.proposedByStaffId,
    proposedAt: row.proposedAt,
    decidedByStaffId: row.decidedByStaffId,
    decidedAt: row.decidedAt,
    decisionNote: row.decisionNote,
    failureMessage: row.failureMessage,
  };
}

/**
 * La saisie d'un brouillon est souple : son motif n'y est peut-être pas
 * encore. Il n'est dit que s'il est choisi et connu de son geste — jamais
 * deviné.
 */
export function draftTrailOf(row: DraftTrailRow): DraftTrailRecord {
  const gesture = oneOf(
    ADJUSTMENT_DRAFT_GESTURES,
    row.gesture,
    "accounting_adjustment_draft.gesture",
  );
  return {
    id: row.id,
    gesture,
    reason: draftReasonOf(gesture, row.payload),
    updatedByStaffId: row.updatedByStaffId,
    updatedAt: row.updatedAt,
  };
}

function draftReasonOf(gesture: AdjustmentProposalGesture, payload: unknown): string | null {
  if (!isJsonRecord(payload) || typeof payload["reasonCode"] !== "string") {
    return null;
  }
  const label = labelOf(gesture, payload["reasonCode"]);
  if (label === null) {
    return null;
  }
  const text = payload["reason"];
  return sentenceOf(label, typeof text === "string" ? text : "");
}

function labelOf(gesture: AdjustmentProposalGesture, reasonCode: string): string | null {
  return new Map(Object.entries(REASON_LABELS[gesture])).get(reasonCode) ?? null;
}

function sentenceOf(label: string, text: string): string {
  const trimmed = text.trim();
  return trimmed === "" ? label : `${label}${SEPARATOR}${trimmed}`;
}

function oneOf<T extends string>(known: readonly T[], value: string, field: string): T {
  const found = known.find((entry) => entry === value);
  if (found === undefined) {
    throw new CorruptedRecordError(field);
  }
  return found;
}
