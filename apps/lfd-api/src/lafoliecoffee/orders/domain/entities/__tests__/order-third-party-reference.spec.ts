import {
  InvalidThirdPartyOrderReferenceError,
  ThirdPartyReferenceAlreadyRecordedError,
  ThirdPartyReferenceNotApplicableError,
} from "../../errors/third-party-settlement-errors.js";
import {
  OrderThirdPartyReference,
  type OrderThirdPartyReferenceSnapshot,
} from "../order-third-party-reference.js";

const BLANK: OrderThirdPartyReferenceSnapshot = {
  orderId: "ord_1",
  reference: "ORD-0001",
  settlementVenue: "third_party_app",
  orderReference: null,
};

describe("OrderThirdPartyReference — la référence complétée une fois", () => {
  it("note une référence vide, rognée", () => {
    const thirdParty = OrderThirdPartyReference.fromSnapshot(BLANK);
    expect(thirdParty.record("  UE-4471 ")).toBe("UE-4471");
    expect(thirdParty.toSnapshot().orderReference).toBe("UE-4471");
  });

  it("🔴 une référence posée ne se réécrit pas", () => {
    const thirdParty = OrderThirdPartyReference.fromSnapshot({ ...BLANK, orderReference: "UE-1" });
    expect(() => thirdParty.record("UE-2")).toThrow(ThirdPartyReferenceAlreadyRecordedError);
    expect(thirdParty.toSnapshot().orderReference).toBe("UE-1");
  });

  it.each(["shop_till", "shop_till_prepaid", null] as const)(
    "refuse une commande qui n'est pas réglée par une application (%s)",
    (venue) => {
      const thirdParty = OrderThirdPartyReference.fromSnapshot({
        ...BLANK,
        settlementVenue: venue,
      });
      expect(() => thirdParty.record("UE-1")).toThrow(ThirdPartyReferenceNotApplicableError);
    },
  );

  it("refuse une référence blanche ou trop longue", () => {
    const thirdParty = OrderThirdPartyReference.fromSnapshot(BLANK);
    expect(() => thirdParty.record("   ")).toThrow(InvalidThirdPartyOrderReferenceError);
    expect(() => thirdParty.record("r".repeat(81))).toThrow(InvalidThirdPartyOrderReferenceError);
    expect(thirdParty.toSnapshot().orderReference).toBeNull();
  });
});
