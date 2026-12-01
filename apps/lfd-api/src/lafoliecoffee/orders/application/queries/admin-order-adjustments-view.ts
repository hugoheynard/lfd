import type {
  AdminAdjustmentApproval,
  AdminOrderAdjustments,
  AdminSupplementAdjustment,
} from "@lfd/contracts";

import type { StaffAuthors } from "../../../../staff/directory/domain/staff-author-directory.js";
import type { ApprovedProposalRecord } from "../../../accounting/adjustments/domain/ports/approved-proposals.reader.js";
import type {
  OrderAdjustmentsRecord,
  SupplementAdjustmentRecord,
} from "../../supplement/application/services/order-adjustments-reading.js";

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

/** Les rattrapages, dans la forme du contrat ; `null` sans rattrapage. */
export function adjustmentsViewOf(
  record: OrderAdjustmentsRecord | null,
  staff: StaffAuthors,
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
    })),
  };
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
