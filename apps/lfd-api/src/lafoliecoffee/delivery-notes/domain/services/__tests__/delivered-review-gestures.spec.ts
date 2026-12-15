import { DeliveredReviewInputInvalidError } from "../../errors/delivered-review-errors.js";
import {
  ensureGesturesFit,
  gesturesOf,
  reviewGesturesOf,
  type SaidGesture,
} from "../delivered-review-gestures.js";
import { reviewDepartingOf } from "../delivered-review-lines.js";
import { lineGestureFiguresOf } from "../delivered-review-gesture-figures.js";
import { handedOverNote, ORDER, REPLACEMENT_SKU } from "./delivered-review.fixture.js";

/**
 * Les gestes commerciaux d'une revue, en pur (`plan-geste-commercial.md`,
 * §§ 2.3, 2.4 et 3) : leur forme, ce qui reste parti, le bon Q → Q − N, et
 * l'écart d'un centime montré sans compensation.
 */

function said(overrides: Partial<SaidGesture> = {}): SaidGesture {
  return {
    sku: "CRO",
    quantity: 6,
    mode: "percent",
    value: 5_000,
    reasonCode: "damaged_goods",
    reasonNote: "",
    ...overrides,
  };
}

function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error: unknown) {
    return error instanceof DeliveredReviewInputInvalidError ? error.code : "autre";
  }
}

describe("reviewGesturesOf — la forme d'un geste", () => {
  it("garde le motif avec le geste, et « offert » sans valeur", () => {
    expect(reviewGesturesOf("ORD-1", [said({ mode: "offered", value: null })], [])).toEqual([
      { sku: "CRO", quantity: 6, gesture: { mode: "offered", reasonCode: "damaged_goods" } },
    ]);
  });

  it.each([
    ["deux gestes sur un article", [said(), said()], [], "gesture_twice"],
    ["un geste sur un article en plus", [said({ sku: "BRI" })], ["BRI"], "gesture_on_extra"],
    ["« Autre » sans texte", [said({ reasonCode: "other" })], [], "gesture_reason_missing"],
    [
      "un prix sans valeur",
      [said({ mode: "unit_price", value: null })],
      [],
      "gesture_value_mismatch",
    ],
  ])("%s est refusé", (_case, gestures, extras, kind) => {
    expect(codeOf(() => reviewGesturesOf("ORD-1", gestures, extras))).toBe(
      `delivery_notes.delivered_review.${kind}`,
    );
  });

  it("« Autre » avec un texte passe", () => {
    expect(
      reviewGesturesOf("ORD-1", [said({ reasonCode: "other", reasonNote: "écrasés" })], []),
    ).toHaveLength(1);
  });

  it("une revue d'avant les gestes n'en porte aucun", () => {
    expect(gesturesOf({})).toEqual([]);
  });
});

describe("ensureGesturesFit — jamais plus que ce qui reste parti", () => {
  const onNote = new Set(["CRO"]);

  it("tout ce qui reste parti peut être donné", () => {
    expect(() =>
      ensureGesturesFit("ORD-1", onNote, new Map([["CRO", 6]]), [{ sku: "CRO", quantity: 6 }]),
    ).not.toThrow();
  });

  it("un de plus est refusé", () => {
    expect(
      codeOf(() =>
        ensureGesturesFit("ORD-1", onNote, new Map([["CRO", 6]]), [{ sku: "CRO", quantity: 7 }]),
      ),
    ).toBe("delivery_notes.delivered_review.gesture_more_than_delivered");
  });
});

describe("reviewDepartingOf — le bon d'origine perd les articles du geste", () => {
  const percent = { mode: "percent" as const, value: 5_000, reasonCode: "damaged_goods" };

  it("🔴 ORD-656 : 40 croissants, 6 en geste → le bon dit 34", () => {
    const departing = reviewDepartingOf(ORDER, handedOverNote(), {
      corrections: [],
      replacements: [],
      gestures: [{ sku: "CRO", quantity: 6, gesture: percent }],
    });

    expect(departing.departing).toEqual([{ sku: "CRO", quantity: 34 }]);
    expect(departing.corrected).toBeNull();
    expect(departing.lines).toEqual([]);
  });

  it("le geste se mesure après les repris : 36 partis, 10 remplacés, 26 restent à donner au plus", () => {
    const request = {
      corrections: [{ sku: "CRO", delivered: 36 }],
      replacements: [
        {
          replaced: { sku: "CRO", quantity: 10 },
          originalKept: false,
          pricing: null,
          replacement: { sku: REPLACEMENT_SKU, quantity: 10, saleUnit: "piece" as const },
        },
      ],
    };

    expect(
      reviewDepartingOf(ORDER, handedOverNote(), {
        ...request,
        gestures: [{ sku: "CRO", quantity: 26, gesture: percent }],
      }).departing,
    ).toEqual([{ sku: "CRO", quantity: 0 }]);
    expect(
      codeOf(() =>
        reviewDepartingOf(ORDER, handedOverNote(), {
          ...request,
          gestures: [{ sku: "CRO", quantity: 27, gesture: percent }],
        }),
      ),
    ).toBe("delivery_notes.delivered_review.gesture_more_than_delivered");
  });
});

describe("lineGestureFiguresOf — l'écart d'un centime se montre, il ne se compense pas", () => {
  it("3 articles à 0,33333 € quittent le bon pour 1,00 €, et reviennent offerts", () => {
    const figures = lineGestureFiguresOf(
      "ORD-1",
      { sku: "CRO", saleUnit: "piece", unitPriceMillicents: 33_333, remaining: 4 },
      { sku: "CRO", quantity: 3, gesture: { mode: "offered", reasonCode: "goodwill" } },
      [
        {
          sku: "CRO",
          productName: "Croissant",
          saleUnit: "piece",
          quantity: 3,
          unitPriceMillicents: 0,
          vatRate: 5.5,
          lineTotalCents: 0,
          chainUnitMillicents: 33_333,
        },
      ],
    );

    // total(4) = 1,33 € ; total(1) = 0,33 € : le bon perd 1,00 €, pas 3 × 0,33.
    expect(figures).toEqual({
      gestureQuantity: 3,
      chainUnitMillicents: 33_333,
      gestureUnitMillicents: 0,
      gestureCents: -100,
    });
  });
});
