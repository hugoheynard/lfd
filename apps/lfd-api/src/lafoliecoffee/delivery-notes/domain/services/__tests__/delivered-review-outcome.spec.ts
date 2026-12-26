import { bread } from "../../../../orders/domain/entities/__tests__/supplement-origin.fixture.js";
import {
  DeliveredReviewInputInvalidError,
  OriginalPriceLockedError,
} from "../../errors/delivered-review-errors.js";
import { SubstitutionRefusedError } from "../../errors/substitution-errors.js";
import { deliveredCorrectionOutcomeOf } from "../delivered-correction-outcome.js";
import {
  ensureReviewInputHolds,
  reviewDepartingOf,
  type DeliveredReviewRequest,
} from "../delivered-review-lines.js";
import {
  deliveredReviewOutcomeOf,
  sameDeliveredReviewSeen,
  splitsSupplements,
} from "../delivered-review-outcome.js";
import { ensureBaseUnlocked } from "../original-price-lock.js";
import {
  CROISSANTS,
  handedOverNote,
  ORDER,
  REPLACEMENT_SKU,
  request,
  review,
  RULES,
} from "./delivered-review.fixture.js";

/**
 * **« Revoir le bon remis », en pur** (`plan-revoir-le-bon-remis.md`, § 2.7) :
 * d'abord le livré corrigé, puis les remplacements mesurés sur le bon DÉJÀ
 * corrigé ; le verrou du prix d'origine.
 */

describe("l'ordre du calcul — la correction d'abord, le remplacement mesuré sur le bon corrigé", () => {
  it("🔴 l'exemple du § 2.7, au centime : 36 corrigés, 10 remplacés, la cible est 13,00 €, la remise 1,50 €", () => {
    const outcome = review(request(), [bread(10, 145)]);

    // Bon corrigé : 36 × 1,30 = 46,80 € ; le remplacement en retire 10 : 26 × 1,30 = 33,80 €.
    expect(outcome.seen.supplement?.totalHtCents).toBe(1_300);
    expect(outcome.ceilingCents).toBe(150);
    // Le bon remis garde 26 croissants.
    expect(outcome.correction?.source.lines[0]?.quantity).toBe(26);
    expect(outcome.correction?.source.lines[0]?.lineTotalCents).toBe(3_380);
    // Le client paie, HT, 33,80 € + 13,00 € = 46,80 € : moins les 4 manquants.
    expect(
      (outcome.correction?.source.terms.subtotalCents ?? 0) +
        (outcome.seen.supplement?.totalHtCents ?? 0),
    ).toBe(4_680);
    expect(outcome.seen.replacementPricing).toBe("as_ordered");
  });

  it("mesurée depuis le bon d'avant la correction, la cible serait 18,20 € : la revue ne la prend pas", () => {
    const outcome = review(request(), [bread(10, 200)]);

    // 10 remplaçants à 2,00 € (20,00 €) : ramenés à 13,00 €, pas à 18,20 €.
    expect(outcome.seen.supplement?.totalHtCents).toBe(1_300);
    expect(outcome.ceilingCents).toBe(700);
  });

  it("au prix du remplaçant : aucun plafond, le prix réel", () => {
    const outcome = review(request({ replacementPricing: "replacement" }), [bread(10, 145)]);

    expect(outcome.ceilingCents).toBe(0);
    expect(outcome.seen.supplement?.totalHtCents).toBe(1_450);
  });

  it("🔴 au prix d'origine avec des articles en plus : DEUX compléments, l'article en plus n'est pas ramené", () => {
    const extras = [{ sku: "BRI", quantity: 3, saleUnit: "piece" as const }];
    const brioches = { ...bread(3, 90), sku: "BRI", productName: "Brioche" };
    const input = request({ extras });

    expect(splitsSupplements(input)).toBe(true);
    const outcome = review(input, [bread(10, 145)], [brioches]);

    // Les remplaçants gardent leur cible exacte : 13,00 € HT, la remise 1,50 €.
    expect(outcome.seen.supplement?.totalHtCents).toBe(1_300);
    expect(outcome.ceilingCents).toBe(150);
    // Les brioches, à part, à leur prix : 3 × 0,90 € = 2,70 € HT, rien de ramené.
    expect(outcome.seen.extrasSupplement?.totalHtCents).toBe(270);
    expect(outcome.extrasSupplement?.discountCents).toBe(0);
    // Le facturable, HT : 33,80 € (bon) + 13,00 € + 2,70 € = 49,50 €.
    expect(
      (outcome.correction?.source.terms.subtotalCents ?? 0) +
        (outcome.seen.supplement?.totalHtCents ?? 0) +
        (outcome.seen.extrasSupplement?.totalHtCents ?? 0),
    ).toBe(4_950);
    expect(outcome.totalAfterCents).toBe(
      (outcome.correction?.billableAfterCents ?? 0) +
        (outcome.seen.supplement?.totalCents ?? 0) +
        (outcome.seen.extrasSupplement?.totalCents ?? 0),
    );
  });

  it("🔴 un prix par remplacement, au centime : la cible ne vise que le repris au prix d'origine", () => {
    // 40 croissants à 1,30 € et 20 pains au chocolat à 1,50 €, HT.
    const chocolatines = {
      ...CROISSANTS,
      sku: "PAC",
      productName: "Pain au chocolat",
      unitPriceMillicents: 150_000,
      quantity: 20,
      lineTotalCents: 3_000,
    };
    const order = {
      ...ORDER,
      lines: [CROISSANTS, chocolatines],
      terms: {
        ...ORDER.terms,
        subtotalCents: 8_200,
        vatShares: [{ rate: 5.5, amountCents: 451 }],
        vatCents: 451,
        totalCents: 8_651,
      },
    };
    const brioches = { ...bread(5, 90), sku: "BRI", productName: "Brioche" };
    const input = request({
      corrections: [],
      replacements: [
        {
          replaced: { sku: "CRO", quantity: 10 },
          originalKept: false,
          pricing: "as_ordered",
          replacement: { sku: REPLACEMENT_SKU, quantity: 10, saleUnit: "piece" },
        },
        {
          replaced: { sku: "PAC", quantity: 5 },
          originalKept: false,
          pricing: "replacement",
          replacement: { sku: "BRI", quantity: 5, saleUnit: "piece" },
        },
      ],
      replacementPricing: null,
    });

    expect(splitsSupplements(input)).toBe(true);
    const outcome = review(input, [bread(10, 145)], [brioches], order);

    // Les 10 pains de campagne ramenés aux 10 croissants : 13,00 € HT, la remise 1,50 €.
    expect(outcome.seen.supplement?.totalHtCents).toBe(1_300);
    expect(outcome.ceilingCents).toBe(150);
    expect(outcome.replaced.map((article) => article.sku)).toEqual(["CRO"]);
    // Les 5 brioches à leur prix, à part : 4,50 € HT, rien de ramené.
    expect(outcome.seen.extrasSupplement?.totalHtCents).toBe(450);
    expect(outcome.extrasSupplement?.discountCents).toBe(0);
    // Le bon perd les deux repris : 30 × 1,30 + 15 × 1,50 = 61,50 € HT ; le tout, 79,00 €.
    expect(outcome.correction?.source.terms.subtotalCents).toBe(6_150);
    expect(
      (outcome.correction?.source.terms.subtotalCents ?? 0) +
        (outcome.seen.supplement?.totalHtCents ?? 0) +
        (outcome.seen.extrasSupplement?.totalHtCents ?? 0),
    ).toBe(7_900);
  });

  it("un prix par remplacement : « au prix d'origine » sur un article laissé au client est refusé", () => {
    const input = request({
      corrections: [],
      replacements: [
        {
          replaced: { sku: "CRO", quantity: 2 },
          originalKept: true,
          pricing: "as_ordered",
          replacement: { sku: REPLACEMENT_SKU, quantity: 2, saleUnit: "piece" },
        },
      ],
      replacementPricing: null,
    });

    expect(() => ensureReviewInputHolds(ORDER.orderNumber, input)).toThrow(
      DeliveredReviewInputInvalidError,
    );
  });

  it("au prix du remplaçant, les articles en plus partent dans le même complément", () => {
    const input = request({
      replacementPricing: "replacement",
      extras: [{ sku: "BRI", quantity: 3, saleUnit: "piece" }],
    });
    expect(splitsSupplements(input)).toBe(false);
  });

  it("un remplacé au-delà du livré corrigé est refusé, même si le bon d'origine le portait", () => {
    const input = request({ corrections: [{ sku: "CRO", delivered: 8 }] });
    expect(() => reviewDepartingOf(ORDER, handedOverNote(), input)).toThrow(
      SubstitutionRefusedError,
    );
  });

  it("une revue sans correction ni remplacement ne touche pas le bon", () => {
    const departing = reviewDepartingOf(ORDER, handedOverNote(), {
      corrections: [],
      replacements: [],
    });
    expect(departing).toEqual({ corrected: null, departing: null, lines: [], kept: [] });
  });

  it("un livré corrigé seul : le bon change, pas de complément", () => {
    const note = handedOverNote();
    const input = request({ replacements: [], replacementPricing: null });
    const { departing } = reviewDepartingOf(ORDER, note, input);
    const correction = deliveredCorrectionOutcomeOf(ORDER, note, {
      departing: departing ?? [],
      adjustments: RULES,
    });
    const outcome = deliveredReviewOutcomeOf({
      reference: ORDER.orderNumber,
      billableBeforeCents: correction.billableBeforeCents,
      correction,
      corrected: null,
      lines: [],
      supplement: null,
      extrasSupplement: null,
      replacementPricing: null,
      discounts: [],
    });
    expect(outcome.seen.supplement).toBeNull();
    expect(outcome.totalAfterCents).toBe(correction.billableAfterCents);
    expect(sameDeliveredReviewSeen(outcome.seen, { ...outcome.seen })).toBe(true);
    expect(sameDeliveredReviewSeen(outcome.seen, { ...outcome.seen, ceilingCents: 1 })).toBe(false);
  });
});

describe("la saisie d'une revue se tient avant tout calcul", () => {
  function codeOf(input: DeliveredReviewRequest): string | null {
    try {
      ensureReviewInputHolds("ORD-1", input);
    } catch (caught: unknown) {
      return caught instanceof DeliveredReviewInputInvalidError ? caught.code : "autre";
    }
    return null;
  }

  it.each([
    [
      "aucun écart",
      request({ corrections: [], replacements: [], replacementPricing: null }),
      "nothing_to_review",
    ],
    ["un remplacement sans prix", request({ replacementPricing: null }), "pricing_missing"],
    ["un prix sans remplacement", request({ replacements: [] }), "pricing_without_replacement"],
    [
      "un article corrigé deux fois",
      request({
        corrections: [
          { sku: "CRO", delivered: 3 },
          { sku: "CRO", delivered: 4 },
        ],
      }),
      "corrected_twice",
    ],
    [
      "un article corrigé et en plus",
      request({ extras: [{ sku: "CRO", quantity: 1, saleUnit: "piece" }] }),
      "extra_on_altered",
    ],
    [
      "un remplaçant aussi en plus",
      request({
        corrections: [],
        extras: [{ sku: REPLACEMENT_SKU, quantity: 1, saleUnit: "piece" }],
      }),
      "extra_is_replacement",
    ],
  ])("%s est refusé", (_label, input, kind) => {
    expect(codeOf(input)).toBe(`delivery_notes.delivered_review.${kind}`);
  });

  it("une revue cohérente passe", () => {
    expect(codeOf(request())).toBeNull();
  });
});

describe("le verrou du prix d'origine", () => {
  it("🔴 un remplacement appliqué au prix d'origine fige la base du bon", () => {
    expect(() => ensureBaseUnlocked(["replacement", "as_ordered"])).toThrow(
      OriginalPriceLockedError,
    );
  });

  it("🔴 un plafond d'avant le choix du prix (`legacy_ceiling`) verrouille de même", () => {
    expect(() => ensureBaseUnlocked(["legacy_ceiling"])).toThrow(OriginalPriceLockedError);
  });

  it("un remplacement au prix du remplaçant ne verrouille rien", () => {
    expect(() => ensureBaseUnlocked(["replacement", null])).not.toThrow();
  });
});
