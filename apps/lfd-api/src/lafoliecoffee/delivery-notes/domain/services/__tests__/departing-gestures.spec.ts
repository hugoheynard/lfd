import type { DepartingGesture } from "../../../../orders/domain/value-objects/departing-gesture.js";
import {
  DeliveredBelowGesturesError,
  DepartingGestureInvalidError,
} from "../../errors/departing-gesture-errors.js";
import { ensureGesturesHold, MAX_GESTURES_PER_ARTICLE, wordingOf } from "../departing-gestures.js";
import { departingGesture, halfPriceGesture } from "./departing-gesture.fixture.js";

const TEN = [{ sku: "CRO", quantity: 10 }];

function refusalOf(gestures: readonly DepartingGesture[], departing = TEN): unknown {
  try {
    ensureGesturesHold("ORD-7", departing, gestures);
    return null;
  } catch (error: unknown) {
    return error;
  }
}

describe("ensureGesturesHold — l'invariant des gestes d'un bon", () => {
  it("admet des gestes différents jusqu'à tout le livré", () => {
    const gestures = [departingGesture({ quantity: 5 }), halfPriceGesture({ quantity: 5 })];

    expect(refusalOf(gestures)).toBeNull();
  });

  it("refuse une somme au-delà du livré, et la dit dans les mots de la commande", () => {
    const order = {
      lines: [
        {
          sku: "CRO",
          productName: "Comté",
          unitPriceMillicents: 100_000,
          vatRate: 5.5,
          quantity: 2_000,
          saleUnit: "weight" as const,
          lineTotalCents: 200,
          unitPriceTtcCents: null,
          lineTotalTtcCents: null,
          pickupDiscountEligible: true,
        },
      ],
    };
    const run = () => {
      ensureGesturesHold(
        "ORD-7",
        [{ sku: "CRO", quantity: 250 }],
        [departingGesture({ quantity: 500 })],
        wordingOf(order),
      );
    };

    expect(run).toThrow(DeliveredBelowGesturesError);
    expect(run).toThrow(/500 g × Comté .* ORD-7 .* 250 g/u);
  });

  it("refuse un geste sur un article qui n'est pas parti", () => {
    expect(refusalOf([departingGesture({ sku: "PAC" })])).toBeInstanceOf(
      DeliveredBelowGesturesError,
    );
  });

  it.each<[string, readonly DepartingGesture[], string]>([
    ["un rang nul", [departingGesture({ rank: 0 })], "rank_invalid"],
    ["deux fois le même rang", [departingGesture(), halfPriceGesture({ rank: 1 })], "rank_invalid"],
    ["une quantité nulle", [departingGesture({ quantity: 0 })], "quantity_invalid"],
    ["« offert » avec une valeur", [departingGesture({ value: 10 })], "value_mismatch"],
    ["« offert » qui se paie", [departingGesture({ unitPriceMillicents: 1 })], "value_mismatch"],
    ["un pourcentage sans valeur", [halfPriceGesture({ value: null })], "value_mismatch"],
    [
      "un prix qui ne baisse pas",
      [halfPriceGesture({ unitPriceMillicents: 100_000 })],
      "price_not_lower",
    ],
    ["« Autre » sans texte", [departingGesture({ reasonCode: "other" })], "reason_missing"],
    ["deux fois le même geste", [departingGesture(), departingGesture({ rank: 2 })], "said_twice"],
    [
      "six gestes sur un article",
      Array.from({ length: MAX_GESTURES_PER_ARTICLE + 1 }, (_, index) =>
        halfPriceGesture({ rank: index + 1, value: 1_000 + index, quantity: 1 }),
      ),
      "too_many",
    ],
  ])("refuse %s", (_label, gestures, kind) => {
    const refusal = refusalOf(gestures);

    expect(refusal).toBeInstanceOf(DepartingGestureInvalidError);
    expect(refusal).toMatchObject({ code: `delivery_notes.gesture.${kind}` });
  });

  it("deux « Autre » aux textes différents sont deux gestes", () => {
    expect(
      refusalOf([
        departingGesture({ reasonCode: "other", reasonNote: "écrasés" }),
        departingGesture({ rank: 2, reasonCode: "other", reasonNote: "en retard" }),
      ]),
    ).toBeNull();
  });
});
