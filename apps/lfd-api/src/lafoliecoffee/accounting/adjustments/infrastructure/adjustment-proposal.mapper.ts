import {
  ADJUSTMENT_PROPOSAL_GESTURES,
  ADJUSTMENT_PROPOSAL_STATUSES,
  type AdjustmentProposalGesture,
  type AdjustmentProposalStatus,
} from "@lfd/contracts";

import { CorruptedRecordError, isJsonRecord } from "../../../../platform/database/json-columns.js";
import { Prisma } from "../../../../platform/database/client/client.js";
import type {
  AdjustmentProposalState,
  GestureDocument,
  GestureResult,
  GestureValue,
} from "../domain/entities/adjustment-proposal.js";

/** Les colonnes d'une proposition, telles que l'adaptateur les lit. */
export const PROPOSAL_SELECT = {
  id: true,
  orderId: true,
  orderReference: true,
  gesture: true,
  payload: true,
  seen: true,
  reasonCode: true,
  reason: true,
  proposedByStaffId: true,
  proposedAt: true,
  intentKey: true,
  status: true,
  executingByStaffId: true,
  executingSince: true,
  decidedByStaffId: true,
  decidedAt: true,
  decisionNote: true,
  failureMessage: true,
  adjustmentId: true,
  result: true,
} as const;

/** Une ligne lue par {@link PROPOSAL_SELECT}. `payload` et `seen` restent du JSON non typé. */
export interface ProposalRow {
  readonly id: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly gesture: string;
  readonly payload: unknown;
  readonly seen: unknown;
  readonly reasonCode: string;
  readonly reason: string;
  readonly proposedByStaffId: string;
  readonly proposedAt: Date;
  readonly intentKey: string;
  readonly status: string;
  readonly executingByStaffId: string | null;
  readonly executingSince: Date | null;
  readonly decidedByStaffId: string | null;
  readonly decidedAt: Date | null;
  readonly decisionNote: string | null;
  readonly failureMessage: string | null;
  readonly adjustmentId: string | null;
  readonly result: unknown;
}

/**
 * La ligne → l'état de l'agrégat. `payload` et `seen` ne sont vérifiés ici
 * que comme JSON ; leur forme est celle de l'exécuteur du geste, qui les
 * relit par son schéma avant de s'en servir.
 */
export function proposalStateOf(row: ProposalRow): AdjustmentProposalState {
  return {
    id: row.id,
    orderId: row.orderId,
    orderReference: row.orderReference,
    act: {
      gesture: gestureOf(row.gesture),
      payload: documentOf(row.payload, "accounting_adjustment_proposal.payload"),
      seen: documentOf(row.seen, "accounting_adjustment_proposal.seen"),
    },
    reasonCode: row.reasonCode,
    reasonText: row.reason,
    proposedByStaffId: row.proposedByStaffId,
    proposedAt: row.proposedAt,
    intentKey: row.intentKey,
    status: statusOf(row.status),
    execution:
      row.executingByStaffId === null || row.executingSince === null
        ? null
        : { byStaffId: row.executingByStaffId, since: row.executingSince },
    decision:
      row.decidedByStaffId === null || row.decidedAt === null
        ? null
        : {
            byStaffId: row.decidedByStaffId,
            at: row.decidedAt,
            note: row.decisionNote,
            failureMessage: row.failureMessage,
          },
    adjustmentId: row.adjustmentId,
    result: row.result === null ? null : resultOf(row.result),
  };
}

/** Les colonnes qu'une transition écrit. */
export function transitionColumnsOf(state: AdjustmentProposalState) {
  return {
    status: state.status,
    executingByStaffId: state.execution?.byStaffId ?? null,
    executingSince: state.execution?.since ?? null,
    decidedByStaffId: state.decision?.byStaffId ?? null,
    decidedAt: state.decision?.at ?? null,
    decisionNote: state.decision?.note ?? null,
    failureMessage: state.decision?.failureMessage ?? null,
    adjustmentId: state.adjustmentId,
    result: state.result === null ? Prisma.DbNull : { ...state.result },
  };
}

function gestureOf(value: string): AdjustmentProposalGesture {
  const gesture = ADJUSTMENT_PROPOSAL_GESTURES.find((known) => known === value);
  if (gesture === undefined) {
    throw new CorruptedRecordError("accounting_adjustment_proposal.gesture");
  }
  return gesture;
}

function statusOf(value: string): AdjustmentProposalStatus {
  const status = ADJUSTMENT_PROPOSAL_STATUSES.find((known) => known === value);
  if (status === undefined) {
    throw new CorruptedRecordError("accounting_adjustment_proposal.status");
  }
  return status;
}

/** Un `jsonb` objet → un document de geste ; toute autre forme est une ligne corrompue. */
export function documentOf(value: unknown, field: string): GestureDocument {
  if (!isJsonRecord(value)) {
    throw new CorruptedRecordError(field);
  }
  const document: Record<string, GestureValue> = {};
  for (const [key, entry] of Object.entries(value)) {
    document[key] = valueOf(entry, field);
  }
  return document;
}

function valueOf(value: unknown, field: string): GestureValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry: unknown) => valueOf(entry, field));
  }
  return documentOf(value, field);
}

/** Le résultat d'un geste validé : un objet plat de chaînes, de booléens ou de `null`. */
function resultOf(value: unknown): GestureResult {
  if (!isJsonRecord(value)) {
    throw new CorruptedRecordError("accounting_adjustment_proposal.result");
  }
  const result: Record<string, string | boolean | null> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== null && typeof entry !== "string" && typeof entry !== "boolean") {
      throw new CorruptedRecordError("accounting_adjustment_proposal.result");
    }
    result[key] = entry;
  }
  return result;
}
