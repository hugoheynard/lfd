import {
  SupplementLink,
  SupplementLinkReasonError,
  SupplementLinkSelfError,
  type SupplementLinkState,
} from "../supplement-link.js";

/** Le lien d'un complément à son origine (`plan-pointage-avant-facture.md`, § 35, § 6). */

const RECORDED_AT = new Date("2026-11-20T10:00:00.000Z");

const STATE: SupplementLinkState = {
  orderId: "ord_supplement",
  originOrderId: "ord_origin",
  kind: "supplement",
  proposalId: "prop_1",
  recordedByStaffId: "staff_1",
  recordedAt: RECORDED_AT,
  reasonCode: "surplus_not_declared",
  reason: "  Article en plus non saisi  ",
};

describe("SupplementLink", () => {
  it("garde le motif sans ses blancs", () => {
    expect(SupplementLink.record(STATE).state.reason).toBe("Article en plus non saisi");
  });

  it("refuse un motif vide ou plus long que 500 caractères", () => {
    expect(() => SupplementLink.record({ ...STATE, reason: "  " })).toThrow(
      SupplementLinkReasonError,
    );
    expect(() => SupplementLink.record({ ...STATE, reason: "x".repeat(501) })).toThrow(
      SupplementLinkReasonError,
    );
  });

  it("refuse un complément qui serait sa propre origine", () => {
    expect(() => SupplementLink.record({ ...STATE, originOrderId: STATE.orderId })).toThrow(
      SupplementLinkSelfError,
    );
  });
});
