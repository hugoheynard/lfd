import {
  GESTURE_REASON_CODES,
  GESTURE_REASON_LABELS,
  type AdminAdjustmentApproval,
  type AdminCorrectedArticle,
  type AdminCorrectedArticleGesture,
  type AdminCorrectedNoteGesture,
  type AdminOrderAdjustments,
  type AdminSupplementAdjustment,
  type OrderLineView,
} from "@lfd/contracts";

import type { StaffAuthors } from "../../../../staff/directory/domain/staff-author-directory.js";
import type { OrderCorrectionRecord } from "../../../delivery-notes/domain/ports/order-corrections.reader.js";
import {
  mixedSharesOf,
  paidIn,
  withOfferedShare,
} from "../../../delivery-notes/domain/services/offered-share.js";
import type { ApprovedProposalRecord } from "../../../accounting/adjustments/domain/ports/approved-proposals.reader.js";
import type { PastGestureSupplement } from "../../supplement/domain/ports/gesture-supplement-history.reader.js";
import type {
  OrderAdjustmentsRecord,
  SupplementAdjustmentRecord,
} from "../../supplement/application/services/order-adjustments-reading.js";

/** Ce qu'une ligne de la commande dit d'un article corrigé. */
export type CorrectableLine = Pick<
  OrderLineView,
  "sku" | "productName" | "quantity" | "saleUnit" | "gift"
>;

/** Qui a proposé et validé les rattrapages : l'annuaire les nomme en une lecture. */
export function adjustmentAuthorsOf(record: OrderAdjustmentsRecord | null): readonly string[] {
  if (record === null) {
    return [];
  }
  const approvals =
    record.role === "supplement"
      ? [record.approval]
      : record.corrections.map((correction) => correction.approval);
  return approvals.flatMap((approval) =>
    approval === null ? [] : [approval.proposedByStaffId, approval.approvedByStaffId],
  );
}

/**
 * Les rattrapages, dans la forme du contrat ; `null` sans rattrapage. Les
 * lignes sont celles de la commande servie : elles nomment les articles
 * d'une correction et disent ce qui était commandé.
 */
export function adjustmentsViewOf(
  record: OrderAdjustmentsRecord | null,
  staff: StaffAuthors,
  lines: readonly CorrectableLine[],
): AdminOrderAdjustments | null {
  if (record === null) {
    return null;
  }
  if (record.role === "supplement") {
    return supplementViewOf(record, staff);
  }
  return {
    role: "origin",
    supplements: record.supplements.map((link) => ({
      orderId: link.supplementOrderId,
      orderNumber: link.supplementOrderNumber,
      gesture: link.gesture,
      recordedAt: link.recordedAt.toISOString(),
    })),
    corrections: record.corrections.map(({ correction, supplementOrderId, approval }) => ({
      recordedAt: correction.recordedAt.toISOString(),
      reason: correction.reason,
      current: correction.current,
      supplementOrderId,
      approval: approvalViewOf(approval, staff),
      articles: correctedArticlesOf(correction, lines, record.gestures ?? []),
    })),
  };
}

/**
 * Ce qu'une correction a changé, dans l'ordre des lignes de la commande :
 * commandé, livré selon elle — seuls les articles qui diffèrent, ou qui
 * portent un geste. Un article que la correction ne nomme pas n'est pas dit :
 * rien ne permet de lui prêter un livré. Des articles partis sur un complément
 * « geste commercial » ne sont pas des manquants : l'article dit combien, et
 * sur quelle commande. Un geste posé après une correction ne dit rien d'elle,
 * ni un complément déjà ramené sur le bon quand elle a été écrite.
 *
 * Un article payé et offert a deux lignes, et deux réponses : ses pièces payées, et
 * les offertes, qui ne portent aucun geste.
 */
export function correctedArticlesOf(
  correction: OrderCorrectionRecord,
  lines: readonly CorrectableLine[],
  supplements: readonly PastGestureSupplement[] = [],
): readonly AdminCorrectedArticle[] {
  const mixed = mixedSharesOf(lines);
  const delivered = new Map(
    withOfferedShare(lines, correction.departing).map((line) => [line.sku, line]),
  );
  const at = correction.recordedAt.getTime();
  const known = supplements.filter(
    (one) =>
      one.recordedAt.getTime() <= at &&
      (one.movedToNoteAt === null || at < one.movedToNoteAt.getTime()),
  );
  return lines.flatMap((line) => {
    const said = delivered.get(line.sku);
    if (said === undefined) {
      return [];
    }
    const offered = line.gift === true && mixed.has(line.sku);
    const quantity = offered ? (said.offered ?? 0) : paidIn(said);
    const noteGestures = offered ? [] : noteGesturesOn(correction, line.sku);
    if (quantity === line.quantity && noteGestures.length === 0) {
      return [];
    }
    const gestures = offered ? [] : gesturesOn(known, line, quantity);
    return [
      {
        sku: line.sku,
        productName: line.productName,
        saleUnit: line.saleUnit,
        ordered: line.quantity,
        delivered: quantity,
        ...(gestures.length === 0 ? {} : { gestures }),
        ...(noteGestures.length === 0 ? {} : { noteGestures }),
        ...(offered ? { gift: true as const } : {}),
      },
    ];
  });
}

/** Les gestes que cette correction pose sur l'article, par rang, leur motif en toutes lettres. */
function noteGesturesOn(
  { gestures = [] }: OrderCorrectionRecord,
  sku: string,
): readonly AdminCorrectedNoteGesture[] {
  return gestures
    .filter((gesture) => gesture.sku === sku)
    .sort((left, right) => left.rank - right.rank)
    .map(({ quantity, mode, value, reasonCode, reasonNote }) => ({
      quantity,
      mode,
      value,
      reason: gestureReasonOf(reasonCode, reasonNote),
    }));
}

/** « Article abîmé », « Autre — tombés du chariot » ; un code inconnu se dit tel qu'il est écrit. */
function gestureReasonOf(code: string, note: string): string {
  const known = GESTURE_REASON_CODES.find((one) => one === code);
  const label = known === undefined ? code : GESTURE_REASON_LABELS[known];
  return note.trim() === "" ? label : `${label} — ${note.trim()}`;
}

/** Ce que les compléments « geste » portent de cette ligne, jamais plus que ce qui y manque. */
function gesturesOn(
  supplements: readonly PastGestureSupplement[],
  line: CorrectableLine,
  delivered: number,
): readonly AdminCorrectedArticleGesture[] {
  let missing = line.quantity - delivered;
  return supplements.flatMap((one) => {
    const held = one.articles
      .filter((article) => article.sku === line.sku)
      .reduce((sum, article) => sum + article.quantity, 0);
    const quantity = Math.min(held, missing);
    missing -= quantity;
    return quantity <= 0
      ? []
      : [
          {
            orderId: one.supplementOrderId,
            orderNumber: one.supplementOrderNumber,
            quantity,
            ...(one.movedToNoteAt === null ? {} : { movedToNote: true as const }),
          },
        ];
  });
}

function supplementViewOf(
  { link, substitution, approval }: SupplementAdjustmentRecord,
  staff: StaffAuthors,
): AdminSupplementAdjustment {
  const pricing = approval?.pricing ?? null;
  const ceilingCents = substitution?.ceilingCents ?? null;
  return {
    role: "supplement",
    origin: {
      orderId: link.originOrderId,
      orderNumber: link.originOrderNumber,
      receivedOn: link.originReceivedOn,
    },
    gesture: link.gesture,
    recordedAt: link.recordedAt.toISOString(),
    ...(substitution === null
      ? {}
      : {
          pairs: substitution.pairs.map(({ replaced, replacement }) => ({
            replaced: { ...replaced },
            replacement: { ...replacement },
          })),
        }),
    ...(pricing === null ? {} : { pricing }),
    ...(ceilingCents === null ? {} : { ceilingCents }),
    reason: link.reason,
    approval: approvalViewOf(approval, staff),
    ...(link.movedToNote === undefined ? {} : { movedToNote: link.movedToNote }),
  };
}

function approvalViewOf(
  approval: ApprovedProposalRecord | null,
  staff: StaffAuthors,
): AdminAdjustmentApproval | null {
  return approval === null
    ? null
    : {
        proposedByName: staff.nameOf(approval.proposedByStaffId),
        proposedAt: approval.proposedAt.toISOString(),
        approvedByName: staff.nameOf(approval.approvedByStaffId),
        approvedAt: approval.approvedAt.toISOString(),
      };
}
