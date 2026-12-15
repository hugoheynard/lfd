import type { DepartingGesture } from "../../../../orders/domain/value-objects/departing-gesture.js";
import { DeliveredCorrection } from "../../../domain/entities/delivered-correction.js";
import { DeliveredOnGestureSupplementError } from "../../../domain/errors/departing-gesture-errors.js";
import {
  departingGesture,
  halfPriceGesture,
} from "../../../domain/services/__tests__/departing-gesture.fixture.js";
import { departingSourceOf } from "../../../domain/services/departing-source.js";
import type { DeliveredReviewSaid } from "../../../domain/services/delivered-review-lines.js";
import { AUTHOR, RULES, remittedOrder } from "../../__tests__/delivered-correction-doubles.js";
import { deliveredReviewScene } from "../../__tests__/delivered-review-doubles.js";

/**
 * Le livré corrigé et les gestes commerciaux (`plan-geste-sur-le-bon.md`,
 * §§ 2.4 et 4) : une correction garde les gestes du bon, et ne reprend pas les
 * articles qu'un complément « geste » facture déjà. Scène : 10 croissants à
 * 1,00 € HT remis ; les instants ne se comparent qu'entre eux.
 */

type Scene = Awaited<ReturnType<typeof deliveredReviewScene>>;

const croissants = (quantity: number) => [{ sku: "CRO", quantity }];

/** Le bon remis porte ces gestes : la correction vivante, et le bon réécrit sur elle. */
async function withGestures(scene: Scene, gestures: readonly DepartingGesture[]): Promise<void> {
  const live = DeliveredCorrection.record(
    {
      id: "cor_0",
      orderId: "ord_1",
      departing: croissants(10),
      gestures,
      reasonCode: "other",
      reason: "Autre — geste",
      recordedByStaffId: AUTHOR,
      recordedAt: new Date(4_000),
      proposalId: "prop_0",
    },
    null,
  );
  await scene.corrections.save(live, null);
  const [note] = await scene.notes.loadForOrders(["ord_1"]);
  note?.correctAfterHandover(
    departingSourceOf(remittedOrder(), {
      departing: croissants(10),
      adjustments: RULES,
      gestures,
    }),
  );
  if (note !== undefined) {
    await scene.notes.save(note);
  }
}

/** Un complément « geste » d'hier porte `quantity` croissants de la commande. */
function onSupplement(scene: Scene, quantity: number): void {
  scene.gestureSupplements.push({
    originOrderId: "ord_1",
    supplementOrderId: "ord_788",
    supplementOrderNumber: "ORD-788",
    recordedAt: new Date(4_000),
    articles: [{ sku: "CRO", quantity, saleUnit: "piece" }],
  });
}

async function correct(scene: Scene, quantity: number, proposalId = "prop_1"): Promise<void> {
  const preview = await scene.desk.preview("ord_1", croissants(quantity));
  if (preview.kind !== "correctable") {
    throw new TypeError(`aperçu refusé : ${preview.message}`);
  }
  await scene.desk.close({
    orderId: "ord_1",
    departing: croissants(quantity),
    reasonCode: "shortfall_not_declared",
    reason: "Manque",
    staffUserId: AUTHOR,
    proposalId,
    seen: preview.seen,
    intent: { actorId: `proposal:${proposalId}`, key: `proposal:${proposalId}` },
  });
}

const REVIEW: DeliveredReviewSaid = {
  corrections: [],
  replacements: [],
  extras: [],
  replacementPricing: null,
};

describe("« Corriger le livré » sur un bon qui porte des gestes", () => {
  it("🔴 garde les gestes : la correction neuve les reprend, le bon les porte", async () => {
    const scene = await deliveredReviewScene();
    await withGestures(scene, [departingGesture(), halfPriceGesture()]);

    await correct(scene, 7);

    expect((await scene.corrections.liveOf("ord_1"))?.gestures).toEqual([
      departingGesture(),
      halfPriceGesture(),
    ]);
    const [note] = await scene.notes.loadForOrders(["ord_1"]);
    expect(note?.toState().lines.map((line) => [line.quantity, line.unitPriceMillicents])).toEqual([
      [3, 100_000],
      [2, 0],
      [2, 50_000],
    ]);
  });

  it("🔴 l'aperçu dit une ligne par article, toutes ses parts sommées", async () => {
    const scene = await deliveredReviewScene();
    await withGestures(scene, [departingGesture(), halfPriceGesture()]);

    const preview = await scene.desk.preview("ord_1", croissants(7));

    expect(preview).toMatchObject({
      kind: "correctable",
      lines: [
        {
          sku: "CRO",
          quantityBefore: 10,
          quantityAfter: 7,
          lineTotalBeforeCents: 700,
          lineTotalAfterCents: 400,
        },
      ],
    });
  });

  it("refuse un livré ramené sous la somme des gestes, et le dit", async () => {
    const scene = await deliveredReviewScene();
    await withGestures(scene, [departingGesture(), halfPriceGesture()]);

    await expect(scene.desk.preview("ord_1", croissants(3))).resolves.toMatchObject({
      kind: "refused",
      code: "delivery_notes.gesture.delivered_below",
    });
  });

  it("🔴 la revue d'un bon à gestes chiffre son écart au prix de la commande, sur une ligne", async () => {
    const scene = await deliveredReviewScene();
    await withGestures(scene, [departingGesture(), halfPriceGesture()]);

    const preview = await scene.review.preview("ord_1", {
      ...REVIEW,
      corrections: [{ sku: "CRO", delivered: 8 }],
    });

    expect(preview).toMatchObject({
      kind: "possible",
      figures: {
        diffCents: -200,
        remainderCents: 0,
        lines: [{ sku: "CRO", quantity: 10, deliveredQuantity: 8, effectCents: -200 }],
      },
    });
  });
});

describe("le livré d'articles déjà sur un complément « geste commercial »", () => {
  /** Régression : rouvrir la revue d'ORD-548 montrait « parti 0 » ; remettre 50 les facturait deux fois. */
  it("🔴 « Corriger le livré » refuse de les remonter, en nommant la quantité, l'article et la commande", async () => {
    const scene = await deliveredReviewScene();
    await correct(scene, 4);
    onSupplement(scene, 6);

    const preview = await scene.desk.preview("ord_1", croissants(10));

    expect(preview).toMatchObject({
      kind: "refused",
      code: "delivery_notes.correction.on_gesture_supplement",
    });
    expect(preview.kind === "refused" ? preview.message : "").toMatch(
      /^6 × Croissant sont déjà sur ORD-788, en geste commercial .* 4 au plus\.$/u,
    );
    await expect(
      scene.desk.close({
        orderId: "ord_1",
        departing: croissants(10),
        reasonCode: "other",
        reason: "Autre — erreur",
        staffUserId: AUTHOR,
        proposalId: "prop_2",
        seen: { billableBeforeCents: 0, billableAfterCents: 0 },
        intent: { actorId: "proposal:prop_2", key: "proposal:prop_2" },
      }),
    ).rejects.toThrow(DeliveredOnGestureSupplementError);
  });

  it("la revue aussi, et un remplacement de ces prétendus manquants", async () => {
    const scene = await deliveredReviewScene();
    await correct(scene, 4);
    onSupplement(scene, 6);
    const refused = {
      kind: "refused",
      code: "delivery_notes.correction.on_gesture_supplement",
    };

    await expect(
      scene.review.preview("ord_1", { ...REVIEW, corrections: [{ sku: "CRO", delivered: 5 }] }),
    ).resolves.toMatchObject(refused);
    await expect(
      scene.review.preview("ord_1", {
        ...REVIEW,
        replacements: [
          {
            replaced: { sku: "CRO", quantity: null },
            originalKept: false,
            pricing: null,
            replacement: { sku: "PAC", quantity: 6, saleUnit: "piece" },
          },
        ],
        replacementPricing: "replacement",
      }),
    ).resolves.toMatchObject(refused);
  });

  it("un vrai manque se rend : livré et geste ne dépassent pas le commandé", async () => {
    const scene = await deliveredReviewScene();
    await correct(scene, 2);
    onSupplement(scene, 6);

    await expect(scene.desk.preview("ord_1", croissants(4))).resolves.toMatchObject({
      kind: "correctable",
    });
  });

  it("baisser le livré reste possible", async () => {
    const scene = await deliveredReviewScene();
    await correct(scene, 4);
    onSupplement(scene, 6);

    await expect(scene.desk.preview("ord_1", croissants(3))).resolves.toMatchObject({
      kind: "correctable",
    });
  });
});
