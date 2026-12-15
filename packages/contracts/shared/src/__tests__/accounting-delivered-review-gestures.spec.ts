import {
  deliveredReviewInputSchema,
  deliveredReviewSeenSchema,
} from "../accounting-delivered-review.js";

/**
 * « Absent » garde les gestes du bon, `[]` les retire tous : le contrat ne
 * confond jamais les deux, et n'invente aucun champ à qui n'en envoie pas.
 */
describe("les gestes du bon dans le contrat de la revue", () => {
  it("🔴 `[]` traverse, absent reste absent", () => {
    expect(deliveredReviewInputSchema.parse({ noteGestures: [] })).toHaveProperty(
      "noteGestures",
      [],
    );
    const untouched = deliveredReviewInputSchema.parse({});
    expect(untouched).not.toHaveProperty("noteGestures");
    expect(untouched).not.toHaveProperty("movedGestureOrders");
    expect(untouched).not.toHaveProperty("gestures");
  });

  it("plusieurs gestes par article, chacun avec son motif", () => {
    const gesture = {
      sku: "CRO",
      quantity: 10,
      mode: "offered",
      value: null,
      reasonCode: "goodwill",
      reasonNote: "",
    };
    expect(
      deliveredReviewInputSchema.parse({ noteGestures: [gesture, { ...gesture, quantity: 2 }] })
        .noteGestures,
    ).toHaveLength(2);
  });

  it("🔴 un `seen` d'avant les gestes ne gagne aucun champ : son empreinte tient", () => {
    const seen = deliveredReviewSeenSchema.parse({
      correction: null,
      supplement: null,
      ceilingCents: 0,
      replacementPricing: null,
    });
    expect(Object.keys(seen).sort()).toEqual([
      "ceilingCents",
      "correction",
      "extrasSupplement",
      "gestureSupplement",
      "replacementPricing",
      "supplement",
    ]);
  });
});
