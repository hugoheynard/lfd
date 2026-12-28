import type { FolieEventRefundWish } from "../../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../../platform/database/json-columns.js";
import { refundWishSnapshotOf } from "../refund-wish.mapper.js";

// Aucune date n'est jugée à l'horloge ici.
const REQUESTED = new Date("2026-03-05T10:00:00.000Z");

function row(over: Partial<FolieEventRefundWish> = {}): FolieEventRefundWish {
  return {
    id: "rw1",
    ticketId: "tk1",
    purchaseId: "pu1",
    legalEntityId: "arcs",
    eventId: "e1",
    reason: "buyer_request",
    state: "pending",
    requestedAt: REQUESTED,
    settledAt: null,
    settledBy: null,
    decisionId: null,
    lapseReason: null,
    ...over,
  };
}

/** La demande d'après un report se lit avant de s'écrire (plan-e5 § 6.3, q5). */
describe("refund-wish.mapper — le motif d'une demande", () => {
  it.each(["buyer_request", "rescheduled_refund"] as const)("relit %s", (reason) => {
    expect(refundWishSnapshotOf(row({ reason })).reason).toBe(reason);
  });

  it("refuse un motif inconnu", () => {
    expect(() => refundWishSnapshotOf(row({ reason: "whim" }))).toThrow(CorruptedRecordError);
  });
});
