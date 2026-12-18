import { SettlementVenueUnreadableError, settlementVenueOf } from "../settlement-venue.column.js";

describe("settlementVenueOf", () => {
  it("rend null pour une commande sans lieu hors système", () => {
    expect(settlementVenueOf("o1", null)).toBeNull();
  });

  it("rend shop_till tel quel", () => {
    expect(settlementVenueOf("o1", "shop_till")).toBe("shop_till");
  });

  it.each(["shop_till_prepaid", "third_party_app"] as const)(
    "refuse %s, que le domaine ne connaît pas encore, plutôt que de le lire comme à encaisser",
    (venue) => {
      expect(() => settlementVenueOf("o1", venue)).toThrow(SettlementVenueUnreadableError);
    },
  );
});
