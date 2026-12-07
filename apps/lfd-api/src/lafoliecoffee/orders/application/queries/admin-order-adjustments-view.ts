import type {
  AdminAdjustmentApproval,
  AdminCorrectedArticle,
  AdminOrderAdjustments,
  AdminSupplementAdjustment,
  OrderLineView,
} from "@lfd/contracts";

import type { StaffAuthors } from "../../../../staff/directory/domain/staff-author-directory.js";
import type { OrderCorrectionRecord } from "../../../delivery-notes/domain/ports/order-corrections.reader.js";
import type { ApprovedProposalRecord } from "../../../accounting/adjustments/domain/ports/approved-proposals.reader.js";
import type {
  OrderAdjustmentsRecord,
  SupplementAdjustmentRecord,
} from "../../supplement/application/services/order-adjustments-reading.js";

/** Ce qu'une ligne de la commande dit d'un article corrigé. */
export type CorrectableLine = Pick<OrderLineView, "sku" | "productName" | "quantity" | "saleUnit">;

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
      articles: correctedArticlesOf(correction, lines),
    })),
  };
}

/**
 * Ce qu'une correction a changé, dans l'ordre des lignes de la commande :
 * commandé, livré selon elle — seuls les articles qui diffèrent. Un article
 * que la correction ne nomme pas n'est pas dit : rien ne permet de lui
 * prêter un livré.
 */
export function correctedArticlesOf(
  correction: OrderCorrectionRecord,
  lines: readonly CorrectableLine[],
): readonly AdminCorrectedArticle[] {
  const delivered = new Map(correction.departing.map(({ sku, quantity }) => [sku, quantity]));
  return lines.flatMap((line) => {
    const quantity = delivered.get(line.sku);
    return quantity === undefined || quantity === line.quantity
      ? []
      : [
          {
            sku: line.sku,
            productName: line.productName,
            saleUnit: line.saleUnit,
            ordered: line.quantity,
            delivered: quantity,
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
