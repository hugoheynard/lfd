import type { AdjustmentDraftGesture } from "@lfd/contracts";
import type {
  PointageClosureGroupView,
  PointageClosurePayerGroupView,
  PointageClosureView,
  PointageHoldView,
  PointageMarkView,
  PointageOrderView,
} from "@lfd/backoffice-contracts";

import type { LivePointage } from "../../domain/ports/live-pointages.reader.js";
import type { BoardClosure } from "../../domain/services/closure-board.js";
import type { BoardGroup, BoardOrder } from "../../domain/services/closure-board-group.js";
import { upcomingInvoiceOf } from "../../domain/services/upcoming-invoice.js";
import type { PointageHold } from "../../domain/services/pointage-hold.js";

/** Le réglage, pour l'écran : ligne absente, éteint et sans mise en service. */
export function holdViewOf(hold: PointageHold | null): PointageHoldView {
  return hold === null
    ? { holds: false, enabledFrom: null }
    : { holds: hold.holds, enabledFrom: hold.enabledFrom.toISOString() };
}

/** Une clôture, ses comptes, ses factures. */
export function closureViewOf(closure: BoardClosure): PointageClosureView {
  const groups = closure.groups.map(groupViewOf);
  return {
    ...closureFrameOf(closure),
    modes: [...closure.modes],
    orderCount: sum(groups.map((group) => group.orderCount)),
    toPointCount: sum(groups.map((group) => group.toPointCount)),
    retainedCount: groups.filter((group) => group.verdict === "retained").length,
    groups,
  };
}

/** L'instant d'une clôture, celui de sa facture, et si elle est passée. */
export function closureFrameOf(
  closure: BoardClosure,
): Pick<PointageClosureView, "closesAt" | "issuesAt" | "passed"> {
  return {
    closesAt: closure.closesAt.toISOString(),
    issuesAt: closure.issuesAt.toISOString(),
    passed: closure.passed,
  };
}

export function groupViewOf(group: BoardGroup): PointageClosureGroupView {
  return {
    payerCompanyId: group.payerId,
    payerName: group.payerName,
    collectionMeans: group.collectionMeans,
    mandateReference: group.mandateReference,
    budgetCommitmentNumber: group.budgetCommitmentNumber,
    ...(group.separateOrder === undefined ? {} : { separateOrder: { ...group.separateOrder } }),
    periodStartsAt: group.period.startsAt.toISOString(),
    orderCount: group.orders.length,
    toPointCount: group.toPointCount,
    // Reprise : ses bons sont sur une autre facture, celle-ci ne vaut plus rien.
    totalTtcCents: group.verdict === "resumed" ? null : upcomingInvoiceOf(group).ttcCents,
    verdict: group.verdict,
    orderBlockers: [...group.orderBlockers],
    payerBlockers: group.payerBlockers.map((blocker) => ({ ...blocker })),
    periodQuote: group.periodQuote,
    retainedUntil: group.retainedUntil?.toISOString() ?? null,
    resumedOn: group.resumedOn,
    retainedMessage: group.retainedMessage,
  };
}

/**
 * Une facture d'un payeur et ses bons, chacun avec son pointage vivant et
 * les gestes de ses brouillons vivants (`LiveDrafts.gesturesAmong`).
 */
export function payerGroupViewOf(
  group: BoardGroup,
  pointages: ReadonlyMap<string, LivePointage>,
  drafts: ReadonlyMap<string, readonly AdjustmentDraftGesture[]>,
): PointageClosurePayerGroupView {
  return {
    ...groupViewOf(group),
    orders: group.orders.map((row) =>
      orderViewOf(
        row,
        pointages.get(row.order.orderId) ?? null,
        drafts.get(row.order.orderId) ?? [],
      ),
    ),
  };
}

function orderViewOf(
  row: BoardOrder,
  pointage: LivePointage | null,
  draftGestures: readonly AdjustmentDraftGesture[],
): PointageOrderView {
  const { order } = row;
  return {
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    companyId: order.companyId,
    receivedOn: order.receivedOn,
    settledOn: row.settledOn,
    totalCents: order.frozen.totalCents,
    gaps: [...row.gaps],
    heldForPointage: order.notPointed === true,
    pointage: pointage === null ? null : markViewOf(pointage),
    hasDraft: draftGestures.length > 0,
    draftGestures,
  };
}

function markViewOf(pointage: LivePointage): PointageMarkView {
  return {
    pointedAt: pointage.pointedAt.toISOString(),
    pointedByStaffId: pointage.pointedByStaffId,
    note: pointage.note,
  };
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
