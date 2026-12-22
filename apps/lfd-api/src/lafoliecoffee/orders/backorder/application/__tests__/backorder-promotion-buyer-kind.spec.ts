import { backorderPricingFrom, backorderPolicyOf } from "../backorder-placement.js";
import { openBackorder, originReplay } from "./backorder-conversion-doubles.js";

/**
 * Le reliquat prolonge une saisie, il n'en est pas une neuve : il hérite du
 * public des promotions de sa commande d'origine, jamais du réglage du jour
 * (`plan-fiche-comptoir-et-promotions.md`, § 7, S3).
 */
describe("le reliquat hérite du public des promotions de son origine", () => {
  it("la politique du reliquat porte le public de l'origine", () => {
    const { policy } = backorderPricingFrom(
      openBackorder({ companyId: null }),
      originReplay({ promotionBuyerKind: "guest" }),
    );

    expect(policy.promotionBuyerKind).toBe("guest");
  });

  it("sans public dit, la politique n'en impose aucun", () => {
    expect(backorderPolicyOf({ lines: [], discounts: [] })).not.toHaveProperty(
      "promotionBuyerKind",
    );
  });
});
