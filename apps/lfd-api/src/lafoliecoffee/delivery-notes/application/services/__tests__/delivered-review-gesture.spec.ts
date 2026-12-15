import { DeliveredReviewInputInvalidError } from "../../../domain/errors/delivered-review-errors.js";
import type {
  DeliveredReviewDeskRequest,
  DeliveredReviewPreview,
} from "../../../domain/ports/delivered-review.desk.js";
import type { DeliveredReviewSaid } from "../../../domain/services/delivered-review-lines.js";
import type { SaidGesture } from "../../../domain/services/delivered-review-gestures.js";
import { AUTHOR } from "../../__tests__/delivered-correction-doubles.js";
import { deliveredReviewScene } from "../../__tests__/delivered-review-doubles.js";

/**
 * **Le geste commercial dans « Revoir le bon remis »**
 * (`plan-geste-commercial.md`, §§ 2.3, 3 et 6) : les N articles quittent le
 * bon d'origine, un complément « geste » les porte réduits, et le fait
 * `order.gesture_recorded` part dans la même unité. Scène : 10 croissants
 * remis ; le complément en double tarifé 2,00 € HT la pièce, réduit par son geste.
 */

type Scene = Awaited<ReturnType<typeof deliveredReviewScene>>;
type Possible = Extract<DeliveredReviewPreview, { kind: "possible" }>;

const CHAIN_MILLICENTS = 200_000;

function gesture(overrides: Partial<SaidGesture> = {}): SaidGesture {
  return {
    sku: "CRO",
    quantity: 3,
    mode: "offered",
    value: null,
    reasonCode: "damaged_goods",
    reasonNote: "",
    ...overrides,
  };
}

function reviewOf(...gestures: SaidGesture[]): DeliveredReviewSaid {
  return { corrections: [], replacements: [], extras: [], gestures, replacementPricing: null };
}

async function possible(scene: Scene, review: DeliveredReviewSaid): Promise<Possible> {
  const preview = await scene.review.preview("ord_1", review);
  if (preview.kind !== "possible") {
    throw new TypeError(`aperçu refusé : ${preview.message}`);
  }
  return preview;
}

function requestOf(review: DeliveredReviewSaid, preview: Possible): DeliveredReviewDeskRequest {
  return {
    orderId: "ord_1",
    review,
    reasonCode: "other",
    reason: "Autre — croissants écrasés",
    staffUserId: AUTHOR,
    proposalId: "prop_1",
    seen: preview.seen,
    intent: { actorId: "proposal:prop_1", key: "proposal:prop_1" },
  };
}

describe("DeliveredReviewDesk — le geste commercial", () => {
  it("🔴 3 croissants offerts : le bon passe à 7, un complément « geste » à zéro les porte, le fait part", async () => {
    const scene = await deliveredReviewScene();
    const review = reviewOf(gesture());
    const preview = await possible(scene, review);

    expect(preview.seen.gestureSupplement).toEqual({
      totalHtCents: 0,
      totalCents: 0,
      unitPrices: [{ sku: "CRO", unitPriceMillicents: 0 }],
    });
    const line = preview.figures?.lines.find((one) => one.sku === "CRO");
    expect(line).toMatchObject({
      gestureQuantity: 3,
      chainUnitMillicents: CHAIN_MILLICENTS,
      gestureUnitMillicents: 0,
    });
    expect(preview.figures?.gestureCents).toBe(line?.gestureCents);
    expect(line?.gestureCents).toBeLessThan(0);

    await scene.review.close(requestOf(review, preview));

    expect(scene.steps).toContain("quote-gesture");
    expect(scene.placing.placed.map((one) => one.kind)).toEqual(["gesture"]);
    const live = [...scene.corrections.rows.values()].find((row) => row.replacedAt === null);
    expect(live?.departing).toEqual([{ sku: "CRO", quantity: 7 }]);
    expect(scene.events.factTypes()).toContain("order.gesture_recorded");
  });

  it("un pourcentage : le prix du geste est la chaîne réduite, la chaîne est gardée", async () => {
    const scene = await deliveredReviewScene();
    const preview = await possible(
      scene,
      reviewOf(gesture({ mode: "percent", value: 5_000, quantity: 2 })),
    );

    expect(preview.figures?.lines.find((one) => one.sku === "CRO")).toMatchObject({
      gestureQuantity: 2,
      chainUnitMillicents: CHAIN_MILLICENTS,
      gestureUnitMillicents: 100_000,
    });
  });

  it("🔴 plus d'articles que ce qui reste parti est refusé, en disant le maximum", async () => {
    const scene = await deliveredReviewScene();
    const review: DeliveredReviewSaid = {
      ...reviewOf(gesture({ quantity: 9 })),
      corrections: [{ sku: "CRO", delivered: 8 }],
    };

    await expect(scene.review.preview("ord_1", review)).rejects.toMatchObject({
      code: "delivery_notes.delivered_review.gesture_more_than_delivered",
    });
  });

  it("🔴 offrir l'article laissé au client : un geste sur la ligne d'un original laissé passe (§ 9)", async () => {
    const scene = await deliveredReviewScene();
    const review: DeliveredReviewSaid = {
      corrections: [],
      replacements: [
        {
          replaced: { sku: "CRO", quantity: 2 },
          originalKept: true,
          pricing: null,
          replacement: { sku: "PAI-CAMPAGNE", quantity: 2, saleUnit: "piece" },
        },
      ],
      extras: [],
      gestures: [gesture({ quantity: 2 })],
      replacementPricing: "replacement",
    };
    const preview = await possible(scene, review);

    await scene.review.close(requestOf(review, preview));

    expect(scene.placing.placed.map((one) => one.kind ?? "supplement")).toEqual([
      "supplement",
      "gesture",
    ]);
    const live = [...scene.corrections.rows.values()].find((row) => row.replacedAt === null);
    expect(live?.departing).toEqual([{ sku: "CRO", quantity: 8 }]);
  });

  it("un geste sur une commande offerte est refusé : il n'y a rien à réduire", async () => {
    const scene = await deliveredReviewScene();
    scene.subjects.subject = { ...scene.subjects.subject, settlementRegime: "offered" };

    const preview = await scene.review.preview("ord_1", reviewOf(gesture()));

    expect(preview).toMatchObject({
      kind: "refused",
      code: "delivery_notes.delivered_review.gesture_on_offered_order",
    });
  });

  it.each([
    ["« Autre » sans texte", gesture({ reasonCode: "other" }), "gesture_reason_missing"],
    ["un pourcentage sans valeur", gesture({ mode: "percent" }), "gesture_value_mismatch"],
    ["« offert » avec une valeur", gesture({ value: 100 }), "gesture_value_mismatch"],
    ["un article absent du bon", gesture({ sku: "BRI" }), "gesture_not_on_note"],
  ])("%s est refusé avant tout prix", async (_case, said, kind) => {
    const scene = await deliveredReviewScene();

    await expect(scene.review.preview("ord_1", reviewOf(said))).rejects.toBeInstanceOf(
      DeliveredReviewInputInvalidError,
    );
    await expect(scene.review.preview("ord_1", reviewOf(said))).rejects.toMatchObject({
      code: `delivery_notes.delivered_review.${kind}`,
    });
  });
});
