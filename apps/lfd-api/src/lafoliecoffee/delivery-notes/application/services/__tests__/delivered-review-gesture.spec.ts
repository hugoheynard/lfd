import { DeliveredReviewSeenChangedError } from "../../../domain/errors/delivered-review-errors.js";
import type {
  DeliveredReviewDeskRequest,
  DeliveredReviewPreview,
} from "../../../domain/ports/delivered-review.desk.js";
import type { SaidGesture } from "../../../domain/services/delivered-review-gestures.js";
import type { DeliveredReviewSaid } from "../../../domain/services/delivered-review-lines.js";
import {
  approvedProposal,
  supplementLink,
} from "../../../../orders/supplement/application/__tests__/adjustment-reading-doubles.js";
import { AUTHOR } from "../../__tests__/delivered-correction-doubles.js";
import { deliveredReviewScene } from "../../__tests__/delivered-review-doubles.js";
import { movableOrder } from "../../__tests__/review-gesture-doubles.js";

/**
 * **Le geste commercial porté par le bon, dans « Revoir le bon remis »**
 * (`plan-geste-sur-le-bon.md`, §§ 2.4, 2.5 et 4.2). Scène : 10 croissants remis
 * à 1,00 € HT, 5,5 %, et 8,00 € de port. Aucun complément ne naît d'un geste.
 */

type Scene = Awaited<ReturnType<typeof deliveredReviewScene>>;
type Possible = Extract<DeliveredReviewPreview, { kind: "possible" }>;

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

const HALF = gesture({ quantity: 2, mode: "percent", value: 5_000 });
const BRIOCHES = { sku: "BRI", quantity: 3, saleUnit: "piece" as const };

function said(overrides: Partial<DeliveredReviewSaid> = {}): DeliveredReviewSaid {
  return {
    corrections: [],
    replacements: [],
    extras: [],
    replacementPricing: null,
    ...overrides,
  };
}

function reviewOf(...noteGestures: SaidGesture[]): DeliveredReviewSaid {
  return said({ noteGestures });
}

async function possible(scene: Scene, review: DeliveredReviewSaid): Promise<Possible> {
  const preview = await scene.review.preview("ord_1", review);
  if (preview.kind !== "possible") {
    throw new TypeError(`aperçu refusé : ${preview.message}`);
  }
  return preview;
}

function requestOf(
  review: DeliveredReviewSaid,
  preview: Possible,
  proposalId = "prop_1",
): DeliveredReviewDeskRequest {
  return {
    orderId: "ord_1",
    review,
    reasonCode: "other",
    reason: "Autre — croissants écrasés",
    staffUserId: AUTHOR,
    proposalId,
    seen: preview.seen,
    intent: { actorId: `proposal:${proposalId}`, key: `proposal:${proposalId}` },
  };
}

async function applied(scene: Scene, review: DeliveredReviewSaid, proposalId = "prop_1") {
  const preview = await possible(scene, review);
  await scene.review.close(requestOf(review, preview, proposalId));
  return preview;
}

function liveOf(scene: Scene) {
  return [...scene.corrections.rows.values()].find((row) => row.replacedAt === null);
}

describe("DeliveredReviewDesk — poser un geste sur le bon", () => {
  it("🔴 3 offerts et 2 à −50 % : 10 restent livrés, aucun complément, le bon porte les gestes", async () => {
    const scene = await deliveredReviewScene();

    const preview = await applied(scene, reviewOf(gesture(), HALF));

    expect(scene.placing.placed).toEqual([]);
    expect(liveOf(scene)).toMatchObject({
      departing: [{ sku: "CRO", quantity: 10 }],
      gestures: [
        { rank: 1, quantity: 3, unitPriceMillicents: 0 },
        { rank: 2, quantity: 2, unitPriceMillicents: 50_000 },
      ],
    });
    expect(preview.figures).toMatchObject({
      diffCents: -400,
      gestureCents: -400,
      remainderCents: 0,
    });
    expect(preview.figures?.lines).toMatchObject([
      {
        deliveredQuantity: 10,
        ledger: [],
        effectCents: -400,
        orderPriceQuantity: 5,
        orderPriceCents: 500,
        noteGestures: [
          { quantity: 3, amountCents: 0, chainUnitMillicents: 100_000 },
          { quantity: 2, amountCents: 100, unitPriceMillicents: 50_000 },
        ],
      },
    ]);
  });

  it("🔴 le fait dit l'état avant et après, et `order.gesture_recorded` ne part plus", async () => {
    const scene = await deliveredReviewScene();

    await applied(scene, reviewOf(gesture()));

    expect(scene.events.factTypes()).toEqual([
      "order.delivered_corrected",
      "order.gestures_changed",
    ]);
  });

  it("🔴 `seen` porte les gestes : changer la répartition au même total se voit", async () => {
    const scene = await deliveredReviewScene();
    const offered = await possible(scene, reviewOf(gesture({ quantity: 1 })));
    const halved = reviewOf(HALF);

    expect(offered.seen.correction).toEqual((await possible(scene, halved)).seen.correction);
    await expect(scene.review.close(requestOf(halved, offered))).rejects.toBeInstanceOf(
      DeliveredReviewSeenChangedError,
    );
  });

  it("🔴 l'état des gestes a bougé entre la proposition et sa validation : rien n'est écrit", async () => {
    const scene = await deliveredReviewScene();
    const review = said({ extras: [BRIOCHES], noteGestures: [] });
    const preview = await possible(scene, review);
    // Un geste est posé entre-temps : `[]` le retirerait, ce que l'auteur n'a pas vu.
    await applied(scene, reviewOf(gesture()), "prop_2");

    await expect(scene.review.close(requestOf(review, preview))).rejects.toBeInstanceOf(
      DeliveredReviewSeenChangedError,
    );
    expect(liveOf(scene)?.gestures).toHaveLength(1);
  });

  it("offrir tout le livré est possible : le bon n'est pas vide", async () => {
    const scene = await deliveredReviewScene();

    await applied(scene, reviewOf(gesture({ quantity: 10 })));

    expect(liveOf(scene)?.departing).toEqual([{ sku: "CRO", quantity: 10 }]);
  });
});

describe("DeliveredReviewDesk — modifier, retirer, garder", () => {
  it("🔴 `[]` retire tous les gestes et rend les montants d'avant ; absent les garde", async () => {
    const scene = await deliveredReviewScene();
    const first = await applied(scene, reviewOf(gesture(), HALF));

    const kept = await possible(scene, said({ corrections: [{ sku: "CRO", delivered: 9 }] }));
    expect(kept.seen.noteGestures?.after).toEqual(first.seen.noteGestures?.after);
    expect(kept.figures?.lines[0]).toMatchObject({ gestureCents: 0, effectCents: -100 });

    const removed = await applied(scene, reviewOf(), "prop_2");
    expect(removed.seen.correction?.billableAfterCents).toBe(
      first.seen.correction?.billableBeforeCents,
    );
    expect(removed.figures?.lines[0]?.gestureCents).toBe(400);
    expect(liveOf(scene)).toMatchObject({ gestures: [] });
  });

  it("🔴 renvoyer les gestes en place avec un article en plus : accepté, le bon ne bouge pas", async () => {
    const scene = await deliveredReviewScene();
    await applied(scene, reviewOf(gesture(), HALF));
    const before = liveOf(scene);

    const preview = await applied(
      scene,
      // L'ordre n'est pas un état : le même, rendu à l'envers.
      said({ extras: [BRIOCHES], noteGestures: [HALF, gesture()] }),
      "prop_2",
    );

    expect(preview.seen.correction).toBeNull();
    expect(preview.seen.noteGestures).toBeUndefined();
    expect(liveOf(scene)?.id).toBe(before?.id);
  });

  it("🔴 ni verrou du prix d'origine quand les gestes ne bougent pas ; verrou quand ils bougent", async () => {
    const scene = await deliveredReviewScene();
    await applied(scene, reviewOf(gesture()));
    scene.lockLinks.push(
      supplementLink({ originOrderId: "ord_1", gesture: "substitution", proposalId: "prop_0" }),
    );
    scene.lockApprovals.push(approvedProposal({ proposalId: "prop_0", pricing: "as_ordered" }));

    await possible(scene, said({ extras: [BRIOCHES], noteGestures: [gesture()] }));
    expect(await scene.review.preview("ord_1", reviewOf())).toMatchObject({
      kind: "refused",
      code: "delivery_notes.original_price_locked",
    });
  });

  it("renvoyer les gestes en place, et rien d'autre, n'est pas une revue", async () => {
    const scene = await deliveredReviewScene();
    await applied(scene, reviewOf(gesture()));

    for (const review of [reviewOf(gesture()), said()]) {
      await expect(scene.review.preview("ord_1", review)).rejects.toMatchObject({
        code: "delivery_notes.delivered_review.nothing_to_review",
      });
    }
  });

  it("changer le seul texte d'un motif ne change pas le bon : « inchangé »", async () => {
    const scene = await deliveredReviewScene();
    await applied(scene, reviewOf(gesture()));

    expect(
      await scene.review.preview("ord_1", reviewOf(gesture({ reasonNote: "écrasés" }))),
    ).toMatchObject({ kind: "refused", code: "delivery_notes.correction.unchanged" });
  });
});

describe("DeliveredReviewDesk — un geste avec le reste de la revue", () => {
  it("🔴 se mesure sur ce qui reste parti après les remplacements", async () => {
    const scene = await deliveredReviewScene();
    const review = (quantity: number) =>
      said({
        corrections: [{ sku: "CRO", delivered: 8 }],
        replacements: [
          {
            replaced: { sku: "CRO", quantity: null },
            originalKept: false,
            pricing: null,
            replacement: { sku: "PAI-CAMPAGNE", quantity: 2, saleUnit: "piece" },
          },
        ],
        noteGestures: [gesture({ quantity })],
        replacementPricing: "replacement",
      });

    await expect(scene.review.preview("ord_1", review(9))).rejects.toMatchObject({
      code: "delivery_notes.delivered_review.gesture_more_than_delivered",
    });
    await applied(scene, review(8));
    expect(liveOf(scene)).toMatchObject({
      departing: [{ sku: "CRO", quantity: 8 }],
      gestures: [{ quantity: 8 }],
    });
  });

  it("🔴 la cible « au prix d'origine » ignore les gestes", async () => {
    const replaced = said({
      corrections: [{ sku: "CRO", delivered: 8 }],
      replacements: [
        {
          replaced: { sku: "CRO", quantity: null },
          originalKept: false,
          pricing: null,
          replacement: { sku: "PAI-CAMPAGNE", quantity: 2, saleUnit: "piece" },
        },
      ],
      replacementPricing: "as_ordered",
    });
    const alone = await possible(await deliveredReviewScene(), replaced);
    const gestured = await possible(await deliveredReviewScene(), {
      ...replaced,
      noteGestures: [gesture({ quantity: 8 })],
    });

    expect(gestured.seen.ceilingCents).toBe(alone.seen.ceilingCents);
    expect(gestured.seen.supplement).toEqual(alone.seen.supplement);
  });

  it("🔴 une commande offerte ou interne refuse le geste porté par son bon", async () => {
    const scene = await deliveredReviewScene();
    scene.subjects.subject = { ...scene.subjects.subject, settlementRegime: "offered" };

    expect(await scene.review.preview("ord_1", reviewOf(gesture()))).toMatchObject({
      kind: "refused",
      code: "delivery_notes.delivered_review.gesture_on_offered_order",
    });
  });

  it("deux gestes identiques se refusent, « additionnez-les »", async () => {
    const scene = await deliveredReviewScene();

    await expect(
      scene.review.preview("ord_1", reviewOf(gesture(), gesture({ quantity: 1 }))),
    ).rejects.toMatchObject({ code: "delivery_notes.gesture.said_twice" });
  });
});

describe("DeliveredReviewDesk — ramener un complément « geste » sur le bon", () => {
  const moveReview = said({ movedGestureOrders: ["ord_788"] });

  /** 7 croissants au bon, 3 partis en geste sur ORD-788. */
  async function movedScene(): Promise<Scene> {
    const scene = await deliveredReviewScene();
    await applied(scene, said({ corrections: [{ sku: "CRO", delivered: 7 }] }), "prop_0");
    scene.movable.orders.push(movableOrder());
    scene.gestureSupplements.push({
      originOrderId: "ord_1",
      supplementOrderId: "ord_788",
      supplementOrderNumber: "ORD-788",
      recordedAt: new Date(0),
      articles: [{ sku: "CRO", quantity: 3, saleUnit: "piece" }],
    });
    scene.steps.length = 0;
    return scene;
  }

  it("🔴 rend le livré, recopie le geste, annule le complément avant de figer le bon", async () => {
    const scene = await movedScene();

    const preview = await applied(scene, moveReview);

    expect(preview.seen.movedGestureOrders).toEqual([
      { orderId: "ord_788", orderNumber: "ORD-788", totalHtCents: 0, totalCents: 0 },
    ]);
    expect(liveOf(scene)).toMatchObject({
      departing: [{ sku: "CRO", quantity: 10 }],
      gestures: [{ quantity: 3, mode: "offered" }],
    });
    expect(scene.rows.locked.at(-1)).toEqual(["ord_1", "ord_788"]);
    expect(scene.steps).toEqual(["begin", "cancel-moved:ord_788", "end"]);
    expect(scene.canceller.requests).toEqual([
      {
        orderId: "ord_788",
        keptOrderId: "ord_1",
        staffUserId: AUTHOR,
        proposalId: "prop_1",
        reason: "Autre — croissants écrasés",
      },
    ]);
  });

  it("les chiffres comptent le complément avant, et plus après", async () => {
    const scene = await movedScene();
    const [line] = movableOrder().lines;
    if (line?.gesture == null) {
      throw new Error("La ligne de la fixture porte un geste.");
    }
    scene.movable.orders[0] = movableOrder({
      totalHtCents: 150,
      totalCents: 158,
      lines: [
        {
          ...line,
          unitPriceMillicents: 50_000,
          lineTotalCents: 150,
          gesture: { ...line.gesture, mode: "percent", value: 5_000 },
        },
      ],
    });

    const { figures } = await possible(scene, moveReview);

    expect(figures).toMatchObject({ diffCents: 0, remainderCents: 0, gestureCents: -150 });
    expect(figures?.lines[0]).toMatchObject({
      quantity: 7,
      deliveredQuantity: 10,
      ledger: [{ kind: "quantity", quantityBefore: 7, quantityAfter: 10, amountCents: 300 }],
      gestureCents: -150,
      movedGestureCents: -150,
      effectCents: 0,
    });
  });

  it("🔴 dit avec `noteGestures`, l'état est celui-là : le geste ramené se réduit d'un coup", async () => {
    const scene = await movedScene();

    await applied(scene, { ...moveReview, noteGestures: [gesture({ quantity: 1 })] });

    expect(liveOf(scene)).toMatchObject({
      departing: [{ sku: "CRO", quantity: 10 }],
      gestures: [{ quantity: 1 }],
    });
  });

  it("le même geste déjà sur le bon s'additionne", async () => {
    const scene = await movedScene();
    await applied(scene, reviewOf(gesture({ quantity: 2 })), "prop_2");

    await applied(scene, moveReview, "prop_3");

    expect(liveOf(scene)?.gestures).toMatchObject([{ quantity: 5 }]);
  });

  it.each([
    ["corrigé depuis", "corrected", (scene: Scene) => correctedSince(scene)],
    [
      "visé par une proposition",
      "proposal_pending",
      (s: Scene) => s.pending.orderIds.add("ord_788"),
    ],
    [
      "dans un devis en attente",
      "quoted",
      (s: Scene) => s.quotes.byOrder.set("ord_788", { quoteId: "q", quoteNumber: "D-1" }),
    ],
    ["facturé", "engaged", (s: Scene) => s.engagements.invoiced.add("ord_788")],
    ["déjà ramené, ou d'une autre commande", "unknown", (s: Scene) => s.movable.orders.splice(0)],
  ])("🔴 un complément %s est refusé, et nommé", async (_case, kind, arrange) => {
    const scene = await movedScene();
    arrange(scene);

    const preview = await scene.review.preview("ord_1", moveReview);

    expect(preview).toMatchObject({
      kind: "refused",
      code: `delivery_notes.moved_gesture.${kind}`,
    });
    const state = await scene.state.stateOf("ord_1");
    expect(state.movableGestureOrders.map((order) => order.refusal !== null)).toEqual(
      kind === "unknown" ? [] : [true],
    );
  });
});

/** Une correction vivante sur le complément lui-même. */
function correctedSince(scene: Scene): void {
  const [row] = scene.corrections.rows.values();
  if (row !== undefined) {
    scene.corrections.rows.set("cor_788", {
      ...row,
      id: "cor_788",
      orderId: "ord_788",
      replacedAt: null,
    });
  }
}

describe("DeliveredReviewStateReader — ce sur quoi la revue se rouvre", () => {
  it("🔴 le livré, les gestes avec leurs motifs, les compléments à ramener", async () => {
    const scene = await deliveredReviewScene();
    await applied(scene, reviewOf(gesture({ reasonCode: "other", reasonNote: "écrasés" })));
    scene.movable.orders.push(movableOrder());

    expect(await scene.state.stateOf("ord_1")).toMatchObject({
      orderNumber: "ORD-7",
      lines: [
        {
          sku: "CRO",
          orderedQuantity: 10,
          deliveredQuantity: 10,
          unitPriceMillicents: 100_000,
        },
      ],
      noteGestures: [
        {
          sku: "CRO",
          quantity: 3,
          mode: "offered",
          value: null,
          reasonCode: "other",
          reasonNote: "écrasés",
          chainUnitMillicents: 100_000,
          unitPriceMillicents: 0,
        },
      ],
      movableGestureOrders: [
        {
          orderId: "ord_788",
          orderNumber: "ORD-788",
          gestures: [{ quantity: 3, mode: "offered" }],
          refusal: null,
        },
      ],
    });
  });
});
