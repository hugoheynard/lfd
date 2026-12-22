import { asOrderPromotionBuyerKind, promotionBuyerKindOf } from "../order-promotion-buyer-kind.js";

describe("le public des promotions d'une commande", () => {
  it("vaut le public figé quand la saisie en a établi un", () => {
    expect(promotionBuyerKindOf({ buyerKind: "registered", promotionBuyerKind: "guest" })).toBe(
      "guest",
    );
    expect(promotionBuyerKindOf({ buyerKind: "registered", promotionBuyerKind: "unknown" })).toBe(
      "unknown",
    );
  });

  it("vaut la porte d'entrée sinon — toute commande d'avant la colonne", () => {
    expect(promotionBuyerKindOf({ buyerKind: "guest", promotionBuyerKind: null })).toBe("guest");
    expect(promotionBuyerKindOf({ buyerKind: "registered" })).toBe("registered");
  });

  it("lit les trois valeurs du CHECK, et rien d'autre", () => {
    expect(["guest", "registered", "unknown"].map(asOrderPromotionBuyerKind)).toEqual([
      "guest",
      "registered",
      "unknown",
    ]);
    expect(asOrderPromotionBuyerKind("none")).toBeNull();
  });
});
