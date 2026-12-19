import type { FolieEventRefundWish } from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import {
  REFUND_WISH_LAPSES,
  REFUND_WISH_REASONS,
  type RefundWishSnapshot,
  type RefundWishState,
} from "../domain/refund-wish.js";

const STATES: readonly RefundWishState[] = ["pending", "granted", "lapsed"];

/** Une ligne relue ; une valeur inconnue est une ligne corrompue, pas un état à deviner. */
export function refundWishSnapshotOf(row: FolieEventRefundWish): RefundWishSnapshot {
  const state = STATES.find((known) => known === row.state);
  if (state === undefined) {
    throw new CorruptedRecordError("folie_event.refund_wish.state");
  }
  const reason = REFUND_WISH_REASONS.find((known) => known === row.reason);
  if (reason === undefined) {
    throw new CorruptedRecordError("folie_event.refund_wish.reason");
  }
  const lapseReason =
    row.lapseReason === null
      ? null
      : (REFUND_WISH_LAPSES.find((known) => known === row.lapseReason) ?? undefined);
  if (lapseReason === undefined) {
    throw new CorruptedRecordError("folie_event.refund_wish.lapse_reason");
  }
  return {
    id: row.id,
    ticketId: row.ticketId,
    purchaseId: row.purchaseId,
    legalEntityId: row.legalEntityId,
    eventId: row.eventId,
    reason,
    state,
    requestedAt: row.requestedAt,
    settledAt: row.settledAt,
    settledBy: row.settledBy,
    decisionId: row.decisionId,
    lapseReason,
  };
}
