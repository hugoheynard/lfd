import { DeliveredReviewInputInvalidError } from "../../errors/delivered-review-errors.js";
import type { DeliveryNoteSource } from "../../entities/delivery-note.js";
import type { DeliveredReviewSaid, SaidReplacement } from "../delivered-review-lines.js";
import { resolvedReviewOf } from "../delivered-review-missing.js";
import { CROISSANTS, ORDER, REPLACEMENT_SKU } from "./delivered-review.fixture.js";

/** 12 croissants commandés, 12 sur le bon remis. */
const TWELVE: DeliveryNoteSource = {
  ...ORDER,
  orderNumber: "ORD-656",
  lines: [{ ...CROISSANTS, quantity: 12, lineTotalCents: 1_560 }],
};
const NOTE_LINES = TWELVE.lines;

function replaced(quantity: number | null, originalKept = false): SaidReplacement {
  return {
    replaced: { sku: "CRO", quantity },
    originalKept,
    pricing: null,
    replacement: { sku: REPLACEMENT_SKU, quantity: 3, saleUnit: "piece" },
  };
}

function said(overrides: Partial<DeliveredReviewSaid>): DeliveredReviewSaid {
  return {
    corrections: [{ sku: "CRO", delivered: 9 }],
    replacements: [replaced(null)],
    extras: [],
    replacementPricing: "replacement",
    ...overrides,
  };
}

function codeOf(input: DeliveredReviewSaid): string | null {
  try {
    resolvedReviewOf(TWELVE, NOTE_LINES, input);
    return null;
  } catch (error) {
    if (error instanceof DeliveredReviewInputInvalidError) {
      return error.code;
    }
    throw error;
  }
}

describe("resolvedReviewOf — les manquants d'un remplacé se déduisent du livré", () => {
  it("12 commandés, 9 partis : 3 manquants remplacés, et le bon ne bouge que par eux", () => {
    const review = resolvedReviewOf(TWELVE, NOTE_LINES, said({}));

    expect(review.replacements[0]?.replaced).toEqual({ sku: "CRO", quantity: 3 });
    // Le livré « avant remplacement » vaut le bon remis : pas de correction à part.
    expect(review.corrections).toEqual([]);
  });

  /**
   * Régression : ORD-656 — 12 commandés, 3 jamais partis, 9 remplacés : saisis
   * « Parti 9 » puis « manquants 9 », les croissants sortaient deux fois.
   */
  it("ORD-656 : 12 commandés, 0 parti, 9 remplacés — 3 non livrés, 9 remplacés, rien deux fois", () => {
    const review = resolvedReviewOf(
      TWELVE,
      NOTE_LINES,
      said({ corrections: [{ sku: "CRO", delivered: 0 }], replacements: [replaced(9)] }),
    );

    expect(review.replacements[0]?.replaced.quantity).toBe(9);
    // Avant remplacement : 0 parti + 9 remplacés ; le bon finit à 0.
    expect(review.corrections).toEqual([{ sku: "CRO", delivered: 9 }]);
  });

  it("plus de remplacés que de manquants est refusé : 9 partis, 9 remplacés", () => {
    expect(codeOf(said({ replacements: [replaced(9)] }))).toBe(
      "delivery_notes.delivered_review.too_many_replaced",
    );
    expect(() =>
      resolvedReviewOf(TWELVE, NOTE_LINES, said({ replacements: [replaced(4)] })),
    ).toThrow(/3 Croissant au beurre manquent .* que 3 au plus/);
  });

  it("une quantité remplacée de 1 à tous les manquants passe ; le reste est non livré", () => {
    for (const quantity of [1, 3]) {
      const review = resolvedReviewOf(
        TWELVE,
        NOTE_LINES,
        said({ replacements: [replaced(quantity)] }),
      );
      expect(review.replacements[0]?.replaced.quantity).toBe(quantity);
      expect(review.corrections).toEqual(
        quantity === 3 ? [] : [{ sku: "CRO", delivered: 9 + quantity }],
      );
    }
  });

  it("rien ne manque : le remplacement est refusé en nommant l'article", () => {
    expect(() =>
      resolvedReviewOf(TWELVE, NOTE_LINES, said({ corrections: [{ sku: "CRO", delivered: 12 }] })),
    ).toThrow(/Indiquez combien de Croissant au beurre sont partis : au moins un manque/);
  });

  it("sans livré dit, une quantité remplacée se lit comme avant : retirée du bon remis", () => {
    const review = resolvedReviewOf(
      TWELVE,
      NOTE_LINES,
      said({ corrections: [], replacements: [replaced(3)] }),
    );

    expect(review.replacements[0]?.replaced.quantity).toBe(3);
    expect(review.corrections).toEqual([]);
  });

  it("un bon remis à 10 sur 12 commandés se relève au commandé avant que les manquants en sortent", () => {
    const lines = [{ ...CROISSANTS, quantity: 10, lineTotalCents: 1_300 }];

    const review = resolvedReviewOf(TWELVE, lines, said({}));

    expect(review.corrections).toEqual([{ sku: "CRO", delivered: 12 }]);
    expect(review.replacements[0]?.replaced.quantity).toBe(3);
  });

  it("un original laissé au client ne déduit rien : sans quantité, le remplaçant accompagne son livré", () => {
    const fromDelivered = resolvedReviewOf(
      TWELVE,
      NOTE_LINES,
      said({ replacements: [replaced(null, true)] }),
    );
    expect(fromDelivered.replacements[0]?.replaced.quantity).toBe(9);
    expect(fromDelivered.corrections).toEqual([{ sku: "CRO", delivered: 9 }]);
    expect(
      codeOf(
        said({ corrections: [{ sku: "CRO", delivered: 0 }], replacements: [replaced(null, true)] }),
      ),
    ).toBe("delivery_notes.delivered_review.kept_quantity_missing");
    const review = resolvedReviewOf(
      TWELVE,
      NOTE_LINES,
      said({ corrections: [], replacements: [replaced(2, true)] }),
    );
    expect(review.replacements[0]?.replaced.quantity).toBe(2);
    expect(review.corrections).toEqual([]);
  });

  it("une correction d'un autre article reste telle quelle", () => {
    const corrections = [
      { sku: "CRO", delivered: 9 },
      { sku: "PAC", delivered: 4 },
    ];

    const review = resolvedReviewOf(TWELVE, NOTE_LINES, said({ corrections }));

    expect(review.corrections).toEqual([{ sku: "PAC", delivered: 4 }]);
  });
});
