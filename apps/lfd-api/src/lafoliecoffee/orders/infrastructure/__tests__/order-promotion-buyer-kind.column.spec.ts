import {
  promotionBuyerKindColumnOf,
  UnknownOrderPromotionBuyerKindError,
} from "../order-buyer-kind.column.js";

describe("la colonne orders.promotion_buyer_kind", () => {
  it("garde NULL : la commande se lit avec sa porte", () => {
    expect(promotionBuyerKindColumnOf("ord_1", null)).toBeNull();
  });

  it("lit une valeur du CHECK", () => {
    expect(promotionBuyerKindColumnOf("ord_1", "unknown")).toBe("unknown");
  });

  it("refuse une valeur hors du CHECK plutôt que de replier sur la porte", () => {
    expect(() => promotionBuyerKindColumnOf("ord_1", "none")).toThrow(
      UnknownOrderPromotionBuyerKindError,
    );
  });
});
