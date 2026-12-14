import {
  approvedProposal,
  supplementLink,
} from "../../../../orders/supplement/application/__tests__/adjustment-reading-doubles.js";
import {
  DeliveredReviewSeenChangedError,
  OriginalPriceLockedError,
} from "../../../domain/errors/delivered-review-errors.js";
import type {
  DeliveredReviewDeskRequest,
  DeliveredReviewPreview,
} from "../../../domain/ports/delivered-review.desk.js";
import type { DeliveredReviewSaid } from "../../../domain/services/delivered-review-lines.js";
import { DeliveryNote } from "../../../domain/entities/delivery-note.js";
import { AUTHOR } from "../../__tests__/delivered-correction-doubles.js";
import { deliveredReviewScene } from "../../__tests__/delivered-review-doubles.js";

/**
 * **« Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`, § 2.7) : une
 * seule intention, une seule unité — la correction du bon remis, UN
 * complément pour les remplaçants et les articles en plus, puis le bon
 * d'origine et son solde. Le verrou du prix d'origine tient pour la revue
 * comme pour l'ancien « Corriger le livré ».
 */

type Scene = Awaited<ReturnType<typeof deliveredReviewScene>>;
type Possible = Extract<DeliveredReviewPreview, { kind: "possible" }>;

/** 10 croissants : 8 partis, les 2 manquants (déduits) remplacés par 2 pains, et 3 brioches en plus. */
const FULL: DeliveredReviewSaid = {
  corrections: [{ sku: "CRO", delivered: 8 }],
  replacements: [
    {
      replaced: { sku: "CRO", quantity: null },
      originalKept: false,
      pricing: null,
      replacement: { sku: "PAI-CAMPAGNE", quantity: 2, saleUnit: "piece" },
    },
  ],
  extras: [{ sku: "BRI", quantity: 3, saleUnit: "piece" }],
  replacementPricing: "replacement",
};

/** 2 croissants abîmés laissés au client, 2 pains donnés à la place. */
const KEPT_ONLY: DeliveredReviewSaid = {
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
  replacementPricing: "replacement",
};

const EXTRAS_ONLY: DeliveredReviewSaid = {
  corrections: [],
  replacements: [],
  extras: [{ sku: "BRI", quantity: 3, saleUnit: "piece" }],
  replacementPricing: null,
};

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
    reasonCode: "shortfall_not_declared",
    reason: "Manque non déclaré au départ",
    staffUserId: AUTHOR,
    proposalId: "prop_1",
    seen: preview.seen,
    intent: { actorId: "proposal:prop_1", key: "proposal:prop_1" },
  };
}

/** Un remplacement au prix d'origine déjà appliqué sur la commande. */
function lockAsOrdered(scene: Scene): void {
  scene.lockLinks.push(
    supplementLink({ originOrderId: "ord_1", gesture: "substitution", proposalId: "prop_0" }),
  );
  scene.lockApprovals.push(approvedProposal({ proposalId: "prop_0", pricing: "as_ordered" }));
}

describe("DeliveredReviewDesk — un geste, une unité", () => {
  it("🔴 corrige le bon, écrit UN complément (remplaçant + article en plus) qui nomme la correction, puis fige le bon", async () => {
    const scene = await deliveredReviewScene();
    const preview = await possible(scene, FULL);

    const closed = await scene.review.close(requestOf(FULL, preview));

    expect(closed).toEqual({
      supplementOrderId: "ord_supplement",
      supplementOrderNumber: "ORD-160",
    });
    expect(scene.steps).toEqual(["quote", "prepare", "quote", "begin", "prepare", "place", "end"]);
    const [placed] = scene.placing.placed;
    expect(placed?.substitution?.pairs).toEqual([
      {
        replaced: { sku: "CRO", quantity: 2, saleUnit: "piece" },
        replacement: { sku: "PAI-CAMPAGNE", quantity: 2, saleUnit: "piece" },
      },
    ]);
    expect(scene.placing.composed[0]?.lines.map((line) => line.sku)).toEqual([
      "PAI-CAMPAGNE",
      "BRI",
    ]);
    // Le bon garde les 8 croissants partis ; les 2 manquants sont remplacés.
    const live = [...scene.corrections.rows.values()].find((row) => row.replacedAt === null);
    expect(live?.departing).toEqual([{ sku: "CRO", quantity: 8 }]);
    expect(placed?.substitution?.correctionId).toBe(live?.id);
  });

  it("🔴 au prix d'origine avec des articles en plus : DEUX compléments, celui des remplaçants porte le plafond", async () => {
    const scene = await deliveredReviewScene();
    const review = { ...FULL, replacementPricing: "as_ordered" as const };
    const preview = await possible(scene, review);

    await scene.review.close(requestOf(review, preview));

    expect(scene.placing.placed).toHaveLength(2);
    expect(scene.placing.placed[0]?.substitution?.pricing).toBe("as_ordered");
    expect(scene.placing.placed[1]?.substitution).toBeUndefined();
    expect(scene.placing.composed.map((one) => one.lines.map((line) => line.sku))).toEqual([
      ["PAI-CAMPAGNE"],
      ["BRI"],
    ]);
    expect(preview.seen.extrasSupplement).not.toBeNull();
  });

  it("l'aperçu chiffre en HT : le bon par la facture, les compléments à leur HT, chaque ligne à son prix", async () => {
    const scene = await deliveredReviewScene();
    const preview = await possible(scene, FULL);

    const { figures } = preview;
    if (figures === null) {
      throw new TypeError("aperçu sans chiffres HT");
    }
    const supplementsHt =
      (preview.seen.supplement?.totalHtCents ?? 0) +
      (preview.seen.extrasSupplement?.totalHtCents ?? 0);
    const carried = [...figures.lines, ...figures.extras].reduce(
      (sum, line) => sum + line.effectCents,
      0,
    );
    expect(figures.diffCents).toBe(figures.afterCents - figures.beforeCents);
    expect(figures.diffCents).toBe(carried + figures.remainderCents);
    expect(figures.afterCents).toBeGreaterThan(supplementsHt);
    expect(figures.lines.map((line) => [line.sku, line.ledger.map((entry) => entry.kind)])).toEqual(
      [["CRO", ["not_invoiced", "replacement"]]],
    );
    expect(figures.changes.map((change) => change.kind)).toEqual(["replacement", "extra"]);
    expect(figures.lines[0]).toMatchObject({
      orderedQuantity: 10,
      deliveredQuantity: 8,
      missingQuantity: 2,
      replacedQuantity: 2,
      unreplacedQuantity: 0,
    });
    expect(figures.changes[0]).toMatchObject({
      kind: "replacement",
      orderedQuantity: 10,
      deliveredQuantity: 8,
      missingQuantity: 2,
      replacedQuantity: 2,
      unreplacedQuantity: 0,
      amountCents: figures.lines[0]?.effectCents,
    });
    expect(figures.lines[0]?.replacement).toMatchObject({
      sku: "PAI-CAMPAGNE",
      missingQuantity: 2,
    });
  });

  /**
   * Régression : le livré ET une quantité remplacée saisis tous deux (ORD-656,
   * « Parti 9 » puis « manquants 9 ») retiraient l'article deux fois.
   */
  it("ne retire jamais un article deux fois : plus de remplacés que de manquants est refusé", async () => {
    const scene = await deliveredReviewScene();
    const [replacement] = FULL.replacements;
    if (replacement === undefined) {
      throw new TypeError("remplacement absent");
    }
    const twice = {
      ...FULL,
      replacements: [{ ...replacement, replaced: { sku: "CRO", quantity: 8 } }],
    };

    await expect(scene.review.preview("ord_1", twice)).rejects.toMatchObject({
      code: "delivery_notes.delivered_review.too_many_replaced",
    });
  });

  /** Régression : l'aperçu d'un bon sans en-tête (d'avant E4a) était refusé par les chiffres HT. */
  it("un bon sans en-tête s'aperçoit comme avant, sans chiffres HT", async () => {
    const scene = await deliveredReviewScene();
    const [note] = await scene.notes.loadForOrders(["ord_1"]);
    if (note === undefined) {
      throw new TypeError("bon absent de la scène");
    }
    await scene.notes.save(DeliveryNote.rehydrate({ ...note.toState(), terms: null }));

    const preview = await possible(scene, EXTRAS_ONLY);

    expect(preview.figures).toBeNull();
    expect(preview.supplementLines.map((line) => line.sku)).toEqual(["BRI"]);
  });

  it("des articles en plus seuls : aucun bon corrigé, un complément sans remplacement", async () => {
    const scene = await deliveredReviewScene();
    const preview = await possible(scene, EXTRAS_ONLY);

    await scene.review.close(requestOf(EXTRAS_ONLY, preview));

    expect(scene.corrections.rows.size).toBe(0);
    expect(scene.placing.placed[0]?.substitution).toBeUndefined();
    expect(preview.seen.correction).toBeNull();
  });

  it("un rejeu sous la même intention rend le même complément sans le refaire", async () => {
    const scene = await deliveredReviewScene();
    const preview = await possible(scene, FULL);

    await scene.review.close(requestOf(FULL, preview));
    const again = await scene.review.close(requestOf(FULL, preview));

    expect(again.supplementOrderId).toBe("ord_supplement");
    expect(scene.placing.placed).toHaveLength(1);
  });

  it("un `seen` qui n'est plus celui de l'aperçu refuse sans rien écrire", async () => {
    const scene = await deliveredReviewScene();
    const preview = await possible(scene, FULL);
    const stale = { ...preview, seen: { ...preview.seen, ceilingCents: 1 } };

    await expect(scene.review.close(requestOf(FULL, stale))).rejects.toBeInstanceOf(
      DeliveredReviewSeenChangedError,
    );
    expect(scene.placing.placed).toHaveLength(0);
    expect(scene.corrections.rows.size).toBe(0);
  });
});

describe("repris ou laissé", () => {
  it("🔴 laissé au client : le bon ne change pas, un complément porte le remplaçant, sans remplacement nommé", async () => {
    const scene = await deliveredReviewScene();
    const preview = await possible(scene, KEPT_ONLY);

    await scene.review.close(requestOf(KEPT_ONLY, preview));

    expect(scene.corrections.rows.size).toBe(0);
    expect(preview.seen.correction).toBeNull();
    expect(preview.seen.ceilingCents).toBe(0);
    expect(scene.placing.placed).toHaveLength(1);
    expect(scene.placing.placed[0]?.substitution).toBeUndefined();
    expect(scene.placing.composed[0]?.lines.map((line) => line.sku)).toEqual(["PAI-CAMPAGNE"]);
  });

  it("un remplacement laissé ne bouge pas la base : le verrou du prix d'origine ne le refuse pas", async () => {
    const scene = await deliveredReviewScene();
    lockAsOrdered(scene);

    expect((await scene.review.preview("ord_1", KEPT_ONLY)).kind).toBe("possible");
  });

  it("« au prix d'origine » sur des articles tous laissés : refusé avec sa phrase", async () => {
    const scene = await deliveredReviewScene();
    const review = { ...KEPT_ONLY, replacementPricing: "as_ordered" as const };

    await expect(scene.review.preview("ord_1", review)).rejects.toThrow(
      /laissé au client : il reste facturé/,
    );
  });
});

describe("le verrou du prix d'origine", () => {
  it("🔴 un bon qui porte un remplacement au prix d'origine refuse le livré et un nouveau remplacement", async () => {
    const scene = await deliveredReviewScene();
    lockAsOrdered(scene);

    const preview = await scene.review.preview("ord_1", FULL);

    expect(preview).toMatchObject({
      kind: "refused",
      code: new OriginalPriceLockedError().code,
    });
  });

  it("…mais accepte des articles en plus", async () => {
    const scene = await deliveredReviewScene();
    lockAsOrdered(scene);

    expect((await scene.review.preview("ord_1", EXTRAS_ONLY)).kind).toBe("possible");
  });

  it("🔴 un plafond d'avant le choix du prix (`legacy_ceiling`) verrouille de même", async () => {
    const scene = await deliveredReviewScene();
    scene.lockLinks.push(
      supplementLink({ originOrderId: "ord_1", gesture: "substitution", proposalId: "prop_0" }),
    );
    scene.lockApprovals.push(approvedProposal({ proposalId: "prop_0", pricing: "legacy_ceiling" }));

    expect(await scene.review.preview("ord_1", FULL)).toMatchObject({
      kind: "refused",
      code: new OriginalPriceLockedError().code,
    });
  });

  it("un remplacement au prix du remplaçant ne verrouille rien", async () => {
    const scene = await deliveredReviewScene();
    scene.lockLinks.push(
      supplementLink({ originOrderId: "ord_1", gesture: "substitution", proposalId: "prop_0" }),
    );
    scene.lockApprovals.push(approvedProposal({ proposalId: "prop_0", pricing: "replacement" }));

    expect((await scene.review.preview("ord_1", FULL)).kind).toBe("possible");
  });

  it("🔴 l'ancien « Corriger le livré » est verrouillé de même : une seule règle", async () => {
    const scene = await deliveredReviewScene();
    lockAsOrdered(scene);

    const preview = await scene.desk.preview("ord_1", [{ sku: "CRO", quantity: 8 }]);

    expect(preview).toMatchObject({
      kind: "refused",
      code: "delivery_notes.original_price_locked",
    });
  });
});
