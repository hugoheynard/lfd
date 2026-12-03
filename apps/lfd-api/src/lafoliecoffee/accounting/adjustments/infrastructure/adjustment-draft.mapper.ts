import { ADJUSTMENT_DRAFT_GESTURES } from "@lfd/contracts";

import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import type {
  AdjustmentDraftGesture,
  AdjustmentDraftState,
  AdjustmentDraftStatus,
} from "../domain/entities/adjustment-draft.js";
import { documentOf } from "./adjustment-proposal.mapper.js";

/** Les gestes du CHECK `accounting_adjustment_draft_gesture_known` ; un autre lève. */
const GESTURES: readonly AdjustmentDraftGesture[] = ADJUSTMENT_DRAFT_GESTURES;
const STATUSES: readonly AdjustmentDraftStatus[] = ["open", "proposed", "abandoned"];

/** Les colonnes d'un brouillon, telles que l'adaptateur les lit. */
export const DRAFT_SELECT = {
  id: true,
  orderId: true,
  gesture: true,
  payload: true,
  noteContentVersion: true,
  revision: true,
  updatedByStaffId: true,
  updatedAt: true,
  status: true,
  proposalId: true,
} as const;

/** Une ligne lue par {@link DRAFT_SELECT}. `payload` reste du JSON non typé. */
export interface DraftRow {
  readonly id: string;
  readonly orderId: string;
  readonly gesture: string;
  readonly payload: unknown;
  readonly noteContentVersion: number;
  readonly revision: number;
  readonly updatedByStaffId: string;
  readonly updatedAt: Date;
  readonly status: string;
  readonly proposalId: string | null;
}

/** La ligne → l'état de l'agrégat ; la saisie n'est vérifiée ici que comme objet JSON. */
export function draftStateOf(row: DraftRow): AdjustmentDraftState {
  return {
    id: row.id,
    orderId: row.orderId,
    gesture: oneOf(GESTURES, row.gesture, "accounting_adjustment_draft.gesture"),
    payload: documentOf(row.payload, "accounting_adjustment_draft.payload"),
    noteContentVersion: row.noteContentVersion,
    revision: row.revision,
    updatedByStaffId: row.updatedByStaffId,
    updatedAt: row.updatedAt,
    status: oneOf(STATUSES, row.status, "accounting_adjustment_draft.status"),
    proposalId: row.proposalId,
  };
}

/** Les colonnes qu'une révision ou une transition écrit. */
export function draftColumnsOf(state: AdjustmentDraftState) {
  return {
    payload: { ...state.payload },
    revision: state.revision,
    updatedByStaffId: state.updatedByStaffId,
    updatedAt: state.updatedAt,
    status: state.status,
    proposalId: state.proposalId,
  };
}

function oneOf<T extends string>(known: readonly T[], value: string, field: string): T {
  const found = known.find((entry) => entry === value);
  if (found === undefined) {
    throw new CorruptedRecordError(field);
  }
  return found;
}
