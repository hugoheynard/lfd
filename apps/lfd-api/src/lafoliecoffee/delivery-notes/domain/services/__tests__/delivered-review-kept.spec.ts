import { bread } from "../../../../orders/domain/entities/__tests__/supplement-origin.fixture.js";
import type { DeliveryNoteSource } from "../../entities/delivery-note.js";
import { DeliveredReviewInputInvalidError } from "../../errors/delivered-review-errors.js";
import { SubstitutionRefusedError } from "../../errors/substitution-errors.js";
import type { DeliveryNoteSourceLine } from "../../value-objects/delivery-note-line.js";
import {
  ensureReviewInputHolds,
  reviewDepartingOf,
  type DeliveredReviewRequest,
  type ReviewReplacement,
} from "../delivered-review-lines.js";
import { splitsSupplements } from "../delivered-review-outcome.js";
import {
  CROISSANTS,
  handedOverNote,
  ORDER,
  REPLACEMENT_SKU,
  request,
  review,
} from "./delivered-review.fixture.js";

/**
 * **Repris ou laissé** (`plan-revoir-le-bon-remis.md`, § 2.11), en pur :
 * l'article d'origine laissé au client reste sur le bon, son remplaçant se
 * tarifie au prix du remplaçant, comme un article en plus.
 */

/** 2 brioches données à la place de 2 croissants abîmés, laissés au client. */
const KEPT: ReviewReplacement = {
  replaced: { sku: "CRO", quantity: 2 },
  originalKept: true,
  pricing: null,
  replacement: { sku: "BRI", quantity: 2, saleUnit: "piece" },
};

const BRIOCHES = { ...bread(2, 90), sku: "BRI", productName: "Brioche" };

/** 30 pains au chocolat à 1,45 € HT, à côté des 40 croissants. */
const CHOCOLATINES: DeliveryNoteSourceLine = {
  ...CROISSANTS,
  sku: "CHO",
  productName: "Pain au chocolat",
  unitPriceMillicents: 145_000,
  quantity: 30,
  lineTotalCents: 4_350,
};

const TWO_LINES: DeliveryNoteSource = {
  ...ORDER,
  lines: [CROISSANTS, CHOCOLATINES],
  terms: {
    ...ORDER.terms,
    subtotalCents: 9_550,
    vatShares: [{ rate: 5.5, amountCents: 525 }],
    vatCents: 525,
    totalCents: 10_075,
  },
};

function codeOf(input: DeliveredReviewRequest): string | null {
  try {
    ensureReviewInputHolds("ORD-1", input);
  } catch (caught: unknown) {
    return caught instanceof DeliveredReviewInputInvalidError ? caught.code : "autre";
  }
  return null;
}

describe("un article d'origine laissé au client", () => {
  it("🔴 le bon ne perd rien : aucune correction quand la revue n'a que des remplacements laissés", () => {
    const input = request({
      corrections: [],
      replacements: [KEPT],
      replacementPricing: "replacement",
    });

    expect(reviewDepartingOf(ORDER, handedOverNote(), input)).toEqual({
      corrected: null,
      departing: null,
      lines: [],
      kept: [expect.objectContaining({ replacementSku: KEPT.replacement.sku })],
    });
  });

  it("avec une correction, le bon garde l'article laissé : seul le livré corrigé le change", () => {
    const input = request({
      corrections: [{ sku: "CRO", delivered: 36 }],
      replacements: [KEPT],
      replacementPricing: "replacement",
    });

    const departing = reviewDepartingOf(ORDER, handedOverNote(), input);

    expect(departing.departing).toEqual([{ sku: "CRO", quantity: 36 }]);
    expect(departing.lines).toEqual([]);
  });

  it("🔴 laissé, facturé : le remplaçant au prix du remplaçant, sans plafond, en plus du bon corrigé", () => {
    const input = request({
      corrections: [{ sku: "CRO", delivered: 36 }],
      replacements: [KEPT],
      replacementPricing: "replacement",
    });

    const outcome = review(input, [BRIOCHES]);

    // Le bon : 36 × 1,30 = 46,80 € HT ; les brioches : 2 × 0,90 = 1,80 € HT.
    expect(outcome.correction?.source.lines[0]?.quantity).toBe(36);
    expect(outcome.seen.supplement?.totalHtCents).toBe(180);
    expect(outcome.ceilingCents).toBe(0);
    expect(outcome.replaced).toEqual([]);
    expect(outcome.seen.replacementPricing).toBe("replacement");
  });

  it("un laissé au-delà du livré corrigé est refusé", () => {
    const input = request({
      corrections: [{ sku: "CRO", delivered: 1 }],
      replacements: [KEPT],
      replacementPricing: "replacement",
    });
    expect(() => reviewDepartingOf(ORDER, handedOverNote(), input)).toThrow(
      SubstitutionRefusedError,
    );
  });

  it("🔴 « au prix d'origine » est refusé quand chaque article d'origine est laissé", () => {
    const input = request({ replacements: [KEPT], replacementPricing: "as_ordered" });
    expect(codeOf(input)).toBe("delivery_notes.delivered_review.kept_as_ordered");
    expect(() => ensureReviewInputHolds("ORD-1", input)).toThrow(
      /est laissé au client : il reste facturé, et rien n'est perdu à compenser\. Choisissez le prix du remplaçant\./,
    );
  });

  it("🔴 « offert » est refusé : le geste commercial n'est pas en service", () => {
    const input = request({ replacements: [KEPT], replacementPricing: "offered" });
    expect(codeOf(input)).toBe("delivery_notes.delivered_review.offered_not_yet");
  });

  it("au prix du remplaçant, la saisie passe", () => {
    expect(codeOf(request({ replacements: [KEPT], replacementPricing: "replacement" }))).toBeNull();
  });
});

describe("laissé et repris au prix d'origine, dans une même revue", () => {
  const MIXED = request({
    corrections: [],
    replacements: [
      {
        replaced: { sku: "CHO", quantity: 10 },
        originalKept: false,
        pricing: null,
        replacement: { sku: REPLACEMENT_SKU, quantity: 10, saleUnit: "piece" },
      },
      KEPT,
    ],
    replacementPricing: "as_ordered",
  });

  it("🔴 DEUX compléments : le remplaçant laissé part avec les articles en plus", () => {
    expect(splitsSupplements(MIXED)).toBe(true);
    expect(splitsSupplements({ ...MIXED, replacementPricing: "replacement" })).toBe(false);
    expect(codeOf(MIXED)).toBeNull();
  });

  it("🔴 le remplaçant laissé n'est pas ramené par la remise de plafond", () => {
    const outcome = review(MIXED, [bread(10, 200)], [BRIOCHES], TWO_LINES);

    // Les 10 pains au chocolat repris (14,50 € HT) : le remplaçant ramené à 14,50 €.
    expect(outcome.seen.supplement?.totalHtCents).toBe(1_450);
    expect(outcome.ceilingCents).toBe(550);
    // Les brioches, à part, à leur prix : 1,80 € HT, rien de ramené.
    expect(outcome.seen.extrasSupplement?.totalHtCents).toBe(180);
    expect(outcome.extrasSupplement?.discountCents).toBe(0);
    // Le bon perd les 10 pains au chocolat, garde ses 40 croissants.
    expect(outcome.correction?.source.lines.map((line) => [line.sku, line.quantity])).toEqual([
      ["CRO", 40],
      ["CHO", 20],
    ]);
    expect(outcome.replaced.map((article) => article.sku)).toEqual(["CHO"]);
  });
});
