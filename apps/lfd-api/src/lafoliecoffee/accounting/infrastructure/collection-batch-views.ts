import type { CollectionBatchView, CollectionLineNoticeView } from "@lfd/backoffice-contracts";

import type { StoredBatchRejection } from "../domain/ports/collection-batch.reader.js";
import { depositDeadlineOf } from "../domain/services/collection-calendar.js";
import { bankRejectionFromRow } from "./collection-batch-row.mapper.js";

/** Les formes d'écran d'un lot relu : le rejet, l'avis d'une ligne, le calendrier. */

/** Le rejet tel que l'écran le lit. */
export function storedRejection(
  at: Date | null,
  byStaffId: string | null,
  reason: string | null,
): StoredBatchRejection | null {
  const stamp = bankRejectionFromRow(at, byStaffId, reason);
  return stamp === null
    ? null
    : { at: stamp.at.toISOString(), reason: stamp.reason, byStaffId: stamp.staffId };
}

/** L'avis d'une ligne, tel que l'écran le lit. */
export function lineNotice(
  notices: readonly {
    readonly lineRank: number | null;
    readonly kind: CollectionLineNoticeView["kind"];
    readonly status: CollectionLineNoticeView["status"];
    readonly recipientEmail: string | null;
    readonly sentAt: Date | null;
    readonly failure: string | null;
  }[],
  rank: number,
): CollectionLineNoticeView | null {
  const notice = notices.find((candidate) => candidate.lineRank === rank);
  if (notice === undefined) {
    return null;
  }
  return {
    kind: notice.kind,
    status: notice.status,
    recipientEmail: notice.recipientEmail,
    sentAt: notice.sentAt?.toISOString() ?? null,
    failure: notice.failure,
  };
}

/**
 * L'échéance figée du lot, et la date limite de dépôt au cut-off ACTUEL de
 * l'entité. Un lot d'avant le 2026-10-08 n'a pas d'échéance figée : `null`
 * pour les deux, jamais une valeur recalculée (son XML fait foi).
 */
export function batchCalendar(
  column: Date | null,
  cutoff: {
    readonly depositCutoffBusinessDays: number | null;
    readonly depositCutoffTime: string | null;
  } | null,
): Pick<CollectionBatchView, "requestedCollectionDay" | "depositDeadline"> {
  if (column === null || cutoff === null) {
    return { requestedCollectionDay: null, depositDeadline: null };
  }
  const day = column.toISOString().slice(0, 10);
  const { depositCutoffBusinessDays: businessDaysBefore, depositCutoffTime: time } = cutoff;
  return {
    requestedCollectionDay: day,
    depositDeadline:
      businessDaysBefore === null || time === null
        ? null
        : depositDeadlineOf(day, { businessDaysBefore, time }),
  };
}
