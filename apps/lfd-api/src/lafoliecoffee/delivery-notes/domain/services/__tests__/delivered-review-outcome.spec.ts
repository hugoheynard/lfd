import type { FrozenOrderAdjustments } from "../../../../orders/domain/ports/shortfall-decision.reader.js";
import {
  bread,
  SUPPLEMENT_ORIGIN,
  supplementDraft,
} from "../../../../orders/domain/entities/__tests__/supplement-origin.fixture.js";
import type { OrderLineInput } from "../../../../orders/domain/value-objects/order-line.js";
import { DeliveryNote, type DeliveryNoteSource } from "../../entities/delivery-note.js";
import {
  DeliveredReviewInputInvalidError,
  OriginalPriceLockedError,
} from "../../errors/delivered-review-errors.js";
import { SubstitutionRefusedError } from "../../errors/substitution-errors.js";
import type { DeliveryNoteSourceLine } from "../../value-objects/delivery-note-line.js";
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
import { departingSourceOf } from "../departing-source.js";
import { ensureBaseUnlocked } from "../original-price-lock.js";

/**
 * **« Revoir le bon remis », en pur** (`plan-revoir-le-bon-remis.md`, § 2.7) :
 * d'abord le livré corrigé, puis les remplacements mesurés sur le bon DÉJÀ
 * corrigé ; le verrou du prix d'origine.
 */

/** Le remplaçant des fixtures (`bread`) : il tient ici le rôle du pain au chocolat. */
const REPLACEMENT_SKU = "PAI-CAMPAGNE";
const PLANNED_AT = new Date(1_000);
const HANDED_OVER_AT = new Date(3_000);

/** 40 croissants à 1,30 € HT, TVA 5,5 % : 52,00 € HT. */
const CROISSANTS: DeliveryNoteSourceLine = {
  sku: "CRO",
  productName: "Croissant au beurre",
  unitPriceMillicents: 130_000,
  vatRate: 5.5,
  quantity: 40,
  saleUnit: "piece",
  lineTotalCents: 5_200,
  unitPriceTtcCents: null,
  lineTotalTtcCents: null,
  pickupDiscountEligible: true,
};

const ORDER: DeliveryNoteSource = {
  orderId: "ord_origin",
  orderNumber: "ORD-1184",
  lines: [CROISSANTS],
  terms: {
    subtotalCents: 5_200,
    ttcTerms: null,
    discountCents: 0,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    deliveryVatMode: "standard",
    lateFeeCents: 0,
    lateFeeAdjustment: null,
    vatShares: [{ rate: 5.5, amountCents: 286 }],
    vatCents: 286,
    totalCents: 5_486,
  },
};

const RULES: FrozenOrderAdjustments = {
  discounts: [],
  deliveryFee: null,
  freeDelivery: null,
  lateFee: null,
  deliveryVatMode: "standard",
  exact: null,
};

function handedOverNote(): DeliveryNote {
  const note = DeliveryNote.planFromOrder("dn_origin", ORDER, PLANNED_AT);
  note.handOver(HANDED_OVER_AT, "2030-01-10");
  return note;
}

function request(overrides: Partial<DeliveredReviewRequest> = {}): DeliveredReviewRequest {
  return {
    corrections: [{ sku: "CRO", delivered: 36 }],
    replacements: [
      {
        replaced: { sku: "CRO", quantity: 10 },
        replacement: { sku: REPLACEMENT_SKU, quantity: 10, saleUnit: "piece" },
      },
    ],
    extras: [],
    replacementPricing: "as_ordered",
    ...overrides,
  };
}

/** La revue entière, comme le juge la compose : bon corrigé en mémoire, puis remplacements. */
function review(
  input: DeliveredReviewRequest,
  supplementLines: readonly OrderLineInput[],
  extrasLines: readonly OrderLineInput[] = [],
) {
  const note = handedOverNote();
  const { corrected, departing, lines } = reviewDepartingOf(ORDER, note, input);
  const correction = deliveredCorrectionOutcomeOf(ORDER, note, {
    departing: departing ?? [],
    adjustments: RULES,
  });
  const correctedSource =
    corrected === null
      ? null
      : departingSourceOf(ORDER, { departing: corrected, adjustments: RULES });
  return deliveredReviewOutcomeOf({
    reference: ORDER.orderNumber,
    billableBeforeCents: correction.billableBeforeCents,
    correction,
    corrected:
      correctedSource === null
        ? note.toState()
        : { lines: correctedSource.lines, terms: correctedSource.terms, plannedAt: PLANNED_AT },
    lines,
    supplement: { origin: SUPPLEMENT_ORIGIN, draft: supplementDraft(supplementLines) },
    extrasSupplement:
      extrasLines.length === 0
        ? null
        : { origin: SUPPLEMENT_ORIGIN, draft: supplementDraft(extrasLines) },
    replacementPricing: input.replacementPricing,
    discounts: [],
  });
}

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
    expect(departing).toEqual({ corrected: null, departing: null, lines: [] });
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
