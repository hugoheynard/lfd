import { ttcCentsOf } from "@lfd/money";

import type { BasketDiscount } from "../basket-terms.js";
import { cappedDiscountOf, ceilingNetHtOf, CeilingOutsideLineHtError } from "../basket-ceiling.js";

/**
 * **Le plafond d'un remplacement d'article** (`plan-pointage-avant-facture.md`,
 * § 36, B2) : le plus que le complément peut coûter, traduit du TTC au HT par
 * l'arithmétique de la commande, et la remise du dépassement.
 */

const LABEL = { fr: "Ramené au prix de l'article remplacé", en: "Capped", it: "Limitato" };

const NO_DISCOUNT: BasketDiscount = {
  discountCents: 0,
  discountAdjustment: null,
  discountLabel: null,
  discountPromotionId: null,
  discountTerms: null,
  ineligibleSkus: new Set(),
  basketDiscounts: undefined,
};

describe("ceilingNetHtOf — le plus grand HT dont le TTC tient sous le plafond", () => {
  it.each([
    [300, 5.5],
    [301, 5.5],
    [1_000, 20],
    [999, 10],
    [1, 5.5],
  ])("TTC %i au taux %d : le HT rendu tient, le suivant dépasse", (maxTtc, rate) => {
    const ht = ceilingNetHtOf(maxTtc, rate);

    expect(ttcCentsOf(ht, rate)).toBeLessThanOrEqual(maxTtc);
    expect(ttcCentsOf(ht + 1, rate)).toBeGreaterThan(maxTtc);
  });

  it("un plafond nul ou négatif ne laisse rien", () => {
    expect(ceilingNetHtOf(0, 5.5)).toBe(0);
    expect(ceilingNetHtOf(-40, 5.5)).toBe(0);
  });
});

describe("cappedDiscountOf — la remise du dépassement, en dernière étape", () => {
  it("sans plafond, ou sous le plafond, la remise reste celle reçue", () => {
    expect(cappedDiscountOf(NO_DISCOUNT, 400, null, "line_ht")).toBe(NO_DISCOUNT);
    expect(
      cappedDiscountOf(NO_DISCOUNT, 400, { maxNetHtCents: 400, label: LABEL }, "line_ht"),
    ).toBe(NO_DISCOUNT);
  });

  it("🔴 au-dessus, la remise de plafond retire exactement le dépassement, après les remises rejouées", () => {
    const replayed: BasketDiscount = { ...NO_DISCOUNT, discountCents: 40 };

    const capped = cappedDiscountOf(replayed, 400, { maxNetHtCents: 284, label: LABEL }, "line_ht");

    expect(capped.ceilingDiscount).toEqual({ cents: 76, label: LABEL });
    expect(capped.discountCents).toBe(116);
  });

  it("refuse un plafond sur une commande composée en TTC : le complément est toujours pro", () => {
    expect(() =>
      cappedDiscountOf(NO_DISCOUNT, 400, { maxNetHtCents: 1, label: LABEL }, "exact_ht"),
    ).toThrow(CeilingOutsideLineHtError);
  });
});
