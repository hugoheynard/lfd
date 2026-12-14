/**
 * E2E de **« Revoir le bon remis »** (`documentation/comptabilite/facturation/plan-revoir-le-bon-remis.md`, lot B).
 *
 * Ce que seul le vrai serveur prouve, par la vraie validation à deux et la
 * vraie lecture de la facture du mois :
 * - le livré corrigé et un remplacement au prix d'origine, en UN geste : la
 *   facture est, au centime, celle du seul livré corrigé — le client paie ses
 *   remplaçants au prix des croissants, jamais ceux qui ne sont pas partis ;
 * - le verrou du prix d'origine : le livré et un nouveau remplacement refusés,
 *   l'ancien « Corriger le livré » aussi, un article en plus accepté ;
 * - le motif propre d'une ligne, gardé par la trace.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import type { CreatedIdResponse, OrderAdjustmentStateView } from "@lfd/contracts";

import {
  approve,
  BASE,
  CROISSANT,
  previewOf,
  propose,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import { invoiceOf, proposeReview, reviewed, reviewPreviewOf } from "./delivered-review-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { BAGUETTE_ARTISANE, PAIN_AU_CHOCOLAT } from "./substitution-scene.js";

/** Le pain aux raisins du semis, au taux du croissant : l'article en plus. */
const PAIN_AUX_RAISINS = "VIE-004-1";
const LOCKED = "delivery_notes.original_price_locked";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

/**
 * 3 croissants partis sur 5 : les 2 manquants — DÉDUITS, jamais saisis —
 * remplacés par 2 pains au chocolat, au prix d'origine.
 */
const REVIEW = {
  corrections: [{ sku: CROISSANT, delivered: 3 }],
  replacements: [
    {
      replacedSku: CROISSANT,
      replacementSku: PAIN_AU_CHOCOLAT,
      replacementQuantity: 2,
      reason: { code: "substitution_not_declared", text: "plus de croissants" },
    },
  ],
  replacementPricing: "as_ordered",
};

const EXTRAS_ONLY = { extras: [{ sku: PAIN_AUX_RAISINS, quantity: 1 }] };

describe("« Revoir le bon remis » — le livré corrigé et le remplacement en un geste", () => {
  it("🔴 au prix d'origine, la facture est au centime celle de la commande : les manquants remplacés au prix des croissants", async () => {
    const members = await team(ctx);
    // Le témoin : la même commande, remise telle quelle.
    const witness = await remittedAccountOrder(ctx, 5);
    const expected = await invoiceOf(ctx, witness.id, [witness.id]);

    const origin = await remittedAccountOrder(ctx, 5);
    const supplementId = await reviewed(ctx, origin.id, members, REVIEW);
    const after = await invoiceOf(ctx, origin.id, [origin.id, supplementId]);

    expect(after.categories).toEqual(expected.categories);
    expect(after.totalCents).toBe(expected.totalCents);
  });

  it("🔴 la trace garde le motif propre de la ligne remplacée", async () => {
    const origin = await remittedAccountOrder(ctx, 5);
    await reviewed(ctx, origin.id, await team(ctx), REVIEW);

    const trace = await ctx.prisma.accountingAdjustment.findFirstOrThrow({
      where: { orderId: origin.id, gesture: "delivered_review" },
    });
    expect(trace.reasonCode).toBe("shortfall_not_declared");
    expect(trace.lineReasons).toEqual([
      {
        part: "replacement",
        sku: CROISSANT,
        reasonCode: "substitution_not_declared",
        reason: "Article remplacé non saisi — plus de croissants",
      },
    ]);
  });
});

describe("au prix d'origine, avec des articles en plus", () => {
  it("🔴 deux compléments : les remplaçants ramenés à leur cible, l'article en plus à son prix — la facture au centime", async () => {
    const members = await team(ctx);
    const witness = await remittedAccountOrder(ctx, 5);

    const origin = await remittedAccountOrder(ctx, 5);
    const mainId = await reviewed(ctx, origin.id, members, { ...REVIEW, ...EXTRAS_ONLY });
    const links = await ctx.prisma.orderSupplement.findMany({
      where: { originOrderId: origin.id },
      select: { orderId: true, kind: true },
    });
    expect(links.map((link) => link.kind).sort()).toEqual(["substitution", "supplement"]);
    const extrasId = links.find((link) => link.kind === "supplement")?.orderId ?? "";
    const ceilings = await ctx.prisma.orderDiscount.findMany({
      where: { orderId: { in: [mainId, extrasId] }, kind: "ceiling" },
      select: { orderId: true },
    });
    expect(ceilings.map((one) => one.orderId)).toEqual([mainId]);

    // Le témoin remis tel quel, plus le même article en plus : ce que la revue doit facturer.
    const expected = await invoiceOf(ctx, witness.id, [witness.id, extrasId]);
    const after = await invoiceOf(ctx, origin.id, [origin.id, mainId, extrasId]);
    expect(after.categories).toEqual(expected.categories);
    expect(after.totalCents).toBe(expected.totalCents);
  });
});

describe("ce que l'écran lit : les chiffres HT et les motifs", () => {
  it("🔴 l'aperçu dit en HT, au centime, ce que la facture du mois comptera avant et après", async () => {
    const members = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const review = { ...REVIEW, ...EXTRAS_ONLY };
    const preview = await reviewPreviewOf(members.author.agent, origin.id, review);
    if (preview.kind !== "possible" || preview.figures === undefined) {
      throw new Error("Aperçu sans chiffres HT.");
    }
    const { figures } = preview;
    const witness = await remittedAccountOrder(ctx, 5);
    const { proposalId } = await propose(members.author.agent, witness.id, 4);
    await approve(ctx, members.approver.agent, proposalId);
    // Un bon remis intact : ce que la facture comptait avant la revue.
    const untouched = await remittedAccountOrder(ctx, 5);
    const mainId = await reviewed(ctx, origin.id, members, review);
    const extrasId = (
      await ctx.prisma.orderSupplement.findFirstOrThrow({
        where: { originOrderId: origin.id, kind: "supplement" },
      })
    ).orderId;
    const after = await invoiceOf(ctx, origin.id, [origin.id, mainId, extrasId]);
    const before = await invoiceOf(ctx, witness.id, [untouched.id]);

    const htOf = (invoice: typeof after) =>
      invoice.categories.reduce((sum, category) => sum + category.taxableBaseCents, 0);
    expect(figures.beforeCents).toBe(htOf(before));
    expect(figures.afterCents).toBe(htOf(after));
    // Le livré et le remplacement des croissants : UNE entrée, qui dit l'effet de la ligne.
    expect(figures.changes.map((change) => change.kind)).toEqual(["replacement", "extra"]);
    const [croissants] = figures.lines;
    expect(croissants).toMatchObject({
      orderedQuantity: 5,
      deliveredQuantity: 3,
      missingQuantity: 2,
    });
    expect(figures.changes[0]).toMatchObject({
      orderedQuantity: 5,
      deliveredQuantity: 3,
      missingQuantity: 2,
      amountCents: croissants?.effectCents,
    });
    expect(croissants?.ledger.map((entry) => entry.kind)).toEqual(["not_invoiced", "replacement"]);
    expect(croissants?.replacement).toMatchObject({ sku: PAIN_AU_CHOCOLAT, missingQuantity: 2 });
    expect(croissants?.replacement?.asOrderedCents).toBeGreaterThan(0);
    expect(figures.extras.map((extra) => extra.sku)).toEqual([PAIN_AUX_RAISINS]);
  });

  it("🔴 un prix par remplacement : le repris au prix d'origine sous le plafond, l'autre à son prix — la facture dit l'aperçu", async () => {
    const members = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5, [{ sku: PAIN_AUX_RAISINS, quantity: 4 }]);
    const review = {
      replacements: [
        {
          replacedSku: CROISSANT,
          replacedQuantity: 2,
          replacementSku: PAIN_AU_CHOCOLAT,
          replacementQuantity: 2,
          pricing: "as_ordered",
        },
        {
          replacedSku: PAIN_AUX_RAISINS,
          replacedQuantity: 2,
          replacementSku: BAGUETTE_ARTISANE,
          replacementQuantity: 2,
          pricing: "replacement",
        },
      ],
    };
    const preview = await reviewPreviewOf(members.author.agent, origin.id, review);
    if (preview.kind !== "possible" || preview.figures === undefined) {
      throw new Error("Aperçu refusé ou sans chiffres HT.");
    }

    const mainId = await reviewed(ctx, origin.id, members, review);
    const links = await ctx.prisma.orderSupplement.findMany({
      where: { originOrderId: origin.id },
      select: { orderId: true, kind: true },
    });
    expect(links.map((link) => link.kind).sort()).toEqual(["substitution", "supplement"]);
    const freedId = links.find((link) => link.kind === "supplement")?.orderId ?? "";
    const ceilings = await ctx.prisma.orderDiscount.findMany({
      where: { orderId: { in: [mainId, freedId] }, kind: "ceiling" },
      select: { orderId: true },
    });
    expect(ceilings.map((one) => one.orderId)).toEqual([mainId]);
    const freedLines = await ctx.prisma.orderLine.findMany({ where: { orderId: freedId } });
    expect(freedLines.map((line) => line.sku)).toEqual([BAGUETTE_ARTISANE]);
    const after = await invoiceOf(ctx, origin.id, [origin.id, mainId, freedId]);
    const ht = after.categories.reduce((sum, category) => sum + category.taxableBaseCents, 0);
    expect(preview.figures.afterCents).toBe(ht);
  });

  it("🔴 un motif de qualité s'écrit partout où la revue écrit son motif", async () => {
    const origin = await remittedAccountOrder(ctx, 5);
    const review = {
      ...REVIEW,
      corrections: [
        { sku: CROISSANT, delivered: 4, reason: { code: "quality_rejected_before_departure" } },
      ],
    };

    const supplementId = await reviewed(
      ctx,
      origin.id,
      await team(ctx),
      review,
      "damaged_in_transit",
    );

    const trace = await ctx.prisma.accountingAdjustment.findFirstOrThrow({
      where: { orderId: origin.id, gesture: "delivered_review" },
    });
    expect(trace.reasonCode).toBe("damaged_in_transit");
    expect(trace.lineReasons).toContainEqual(
      expect.objectContaining({
        part: "correction",
        reasonCode: "quality_rejected_before_departure",
      }),
    );
    const link = await ctx.prisma.orderSupplement.findFirstOrThrow({
      where: { orderId: supplementId },
    });
    expect(link.reasonCode).toBe("damaged_in_transit");
    const correction = await ctx.prisma.deliveryNoteCorrection.findFirstOrThrow({
      where: { orderId: origin.id },
    });
    expect(correction.reasonCode).toBe("damaged_in_transit");
  });
});

describe("le verrou du prix d'origine", () => {
  it("🔴 un bon qui porte un remplacement au prix d'origine refuse le livré et le remplacement, accepte un article en plus", async () => {
    const members = await team(ctx);
    const { author } = members;
    const origin = await remittedAccountOrder(ctx, 5);
    await reviewed(ctx, origin.id, members, REVIEW);

    const again = await reviewPreviewOf(author.agent, origin.id, {
      corrections: [{ sku: CROISSANT, delivered: 1 }],
    });
    expect(again).toMatchObject({ kind: "refused", code: LOCKED });

    const extras = await reviewPreviewOf(author.agent, origin.id, EXTRAS_ONLY);
    expect(extras.kind).toBe("possible");
  });

  it("🔴 l'ancien « Corriger le livré » est verrouillé de même", async () => {
    const members = await team(ctx);
    const { author } = members;
    const origin = await remittedAccountOrder(ctx, 5);
    await reviewed(ctx, origin.id, members, REVIEW);

    expect(await previewOf(author.agent, origin.id, 1)).toMatchObject({
      kind: "refused",
      code: LOCKED,
    });
  });

  it("un remplacement au prix du remplaçant ne verrouille rien", async () => {
    const { author, approver } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const proposalId = await proposeReview(author.agent, origin.id, {
      ...REVIEW,
      replacementPricing: "replacement",
    });
    await approve(ctx, approver.agent, proposalId);

    expect((await previewOf(author.agent, origin.id, 1)).kind).toBe("correctable");
  });
});

describe("les manquants se déduisent", () => {
  /**
   * Régression : ORD-656 — 12 commandés, 3 jamais partis, 9 remplacés : saisis
   * « Parti 9 » puis « manquants 9 », les croissants sortaient deux fois.
   */
  it("🔴 rien de parti, une partie des manquants remplacée au prix d'origine : le reste non livré, la facture au centime", async () => {
    const members = await team(ctx);
    // Le témoin : la même commande corrigée seule à 3 — les 3 remplacés au prix des croissants.
    // Un autre article part : une commande où rien ne part se refuse à part.
    const others = [{ sku: PAIN_AUX_RAISINS, quantity: 4 }];
    const witness = await remittedAccountOrder(ctx, 5, others);
    await approve(
      ctx,
      members.approver.agent,
      await proposeReview(members.author.agent, witness.id, {
        corrections: [{ sku: CROISSANT, delivered: 3 }],
      }),
    );
    const expected = await invoiceOf(ctx, witness.id, [witness.id]);
    const origin = await remittedAccountOrder(ctx, 5, others);
    const [line] = REVIEW.replacements;
    const review = {
      ...REVIEW,
      corrections: [{ sku: CROISSANT, delivered: 0 }],
      replacements: [{ ...line, replacedQuantity: 3, replacementQuantity: 4 }],
    };
    const preview = await reviewPreviewOf(members.author.agent, origin.id, review);
    if (preview.kind !== "possible" || preview.figures === undefined) {
      throw new Error(`Aperçu refusé ou sans chiffres HT : ${JSON.stringify(preview)}`);
    }
    expect(preview.figures.lines[0]).toMatchObject({
      orderedQuantity: 5,
      deliveredQuantity: 0,
      missingQuantity: 5,
      replacedQuantity: 3,
      unreplacedQuantity: 2,
    });

    const supplementId = await reviewed(ctx, origin.id, members, review);
    const after = await invoiceOf(ctx, origin.id, [origin.id, supplementId]);

    expect(after.categories).toEqual(expected.categories);
    expect(after.totalCents).toBe(expected.totalCents);
    const ht = after.categories.reduce((sum, category) => sum + category.taxableBaseCents, 0);
    expect(preview.figures.afterCents).toBe(ht);
  });

  it("🔴 plus de remplacés que de manquants est refusé : jamais retiré deux fois", async () => {
    const { author } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const [line] = REVIEW.replacements;

    const response = await author.agent
      .post(`${BASE}/orders/${origin.id}/delivered-review/preview`)
      .send({ ...REVIEW, replacements: [{ ...line, replacedQuantity: 3 }] })
      .expect(400);

    expect(jsonBody<{ code: string }>(response).code).toBe(
      "delivery_notes.delivered_review.too_many_replaced",
    );
  });
});

describe("les refus communs", () => {
  it("🔴 une commande déjà facturée, relevée ou prélevée refuse la revue", async () => {
    const { author } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    await ctx.prisma.orderCollection.update({
      where: { orderId: origin.id },
      data: {
        state: "settled_otherwise",
        settledNote: "réglé par virement",
        settledByStaffId: author.id,
      },
    });

    // Le complément ou le bon le refuse, selon lequel juge en premier : « engagée ».
    const refused = await reviewPreviewOf(author.agent, origin.id, REVIEW);
    expect(refused.kind).toBe("refused");
    expect(refused.kind === "refused" ? refused.code : "").toMatch(/\.engaged$/);
    expect((await reviewPreviewOf(author.agent, origin.id, EXTRAS_ONLY)).kind).toBe("refused");
  });

  it("une seule proposition vivante par commande", async () => {
    const { author } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    await proposeReview(author.agent, origin.id, REVIEW);

    const preview = await reviewPreviewOf(author.agent, origin.id, EXTRAS_ONLY);
    if (preview.kind !== "possible") {
      throw new Error(preview.message);
    }
    await author.agent
      .post(`${BASE}/orders/${origin.id}/delivered-review/proposal`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...EXTRAS_ONLY, reasonCode: "surplus_not_declared", seen: preview.seen })
      .expect(409);
  });

  it("« offert » est refusé avec sa phrase : le geste commercial n'est pas en service", async () => {
    const { author } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const response = await author.agent
      .post(`${BASE}/orders/${origin.id}/delivered-review/preview`)
      .send({
        ...REVIEW,
        replacements: REVIEW.replacements.map((line) => ({ ...line, originalKept: true })),
        replacementPricing: "offered",
      })
      .expect(400);
    expect(jsonBody<{ message: string }>(response).message).toMatch(/geste commercial/);
  });
});

describe("la reprise d'un ancien brouillon", () => {
  it("🔴 une proposition retirée se reprend dans la revue, et son brouillon se clôt avec elle", async () => {
    const { author } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const draftUrl = `${BASE}/orders/${origin.id}/delivered-correction/draft`;
    const saved = jsonBody<{ id: string; revision: number }>(
      await author.agent
        .put(draftUrl)
        .send({
          revision: 0,
          payload: {
            changes: [{ sku: CROISSANT, quantity: 4 }],
            reasonCode: "shortfall_not_declared",
          },
        })
        .expect(200),
    );
    const preview = await previewOf(author.agent, origin.id, 4);
    if (preview.kind !== "correctable") {
      throw new Error(`Aperçu refusé : ${preview.code}`);
    }
    const proposalId = jsonBody<CreatedIdResponse>(
      await author.agent
        .post(`${BASE}/orders/${origin.id}/delivered-correction/proposal`)
        .set(INTENT_KEY, freshIntent())
        .send({
          departing: [{ sku: CROISSANT, quantity: 4 }],
          reasonCode: "shortfall_not_declared",
          reason: "",
          seen: preview.seen,
          draft: { id: saved.id, revision: saved.revision },
        })
        .expect(201),
    ).id;
    await author.agent
      .post(`${BASE}/proposals/${proposalId}/withdrawal`)
      .set(INTENT_KEY, freshIntent())
      .expect(204);
    // L'état de la commande nomme le brouillon vivant, en une lecture : le menu n'en fait pas d'autre.
    const state = jsonBody<OrderAdjustmentStateView>(
      await author.agent.get(`${BASE}/orders/${origin.id}/adjustment-state`).expect(200),
    );
    expect(state.draftGestures).toEqual(["delivered_correction"]);
    const reopened = jsonBody<{ draft: { id: string; revision: number } | null }>(
      await author.agent.get(draftUrl).expect(200),
    ).draft;
    expect(reopened?.id).toBe(saved.id);

    const review = { corrections: [{ sku: CROISSANT, delivered: 4 }] };
    const reviewPreview = await reviewPreviewOf(author.agent, origin.id, review);
    if (reviewPreview.kind !== "possible") {
      throw new Error(`Aperçu refusé : ${reviewPreview.code}`);
    }
    const send = (revision: number) =>
      author.agent
        .post(`${BASE}/orders/${origin.id}/delivered-review/proposal`)
        .set(INTENT_KEY, freshIntent())
        .send({
          ...review,
          reasonCode: "shortfall_not_declared",
          reason: "",
          seen: reviewPreview.seen,
          takenOverDrafts: [{ id: saved.id, revision }],
        });
    // Une révision dépassée : la saisie d'un collègue n'est pas close sans être vue.
    await send((reopened?.revision ?? 0) + 1).expect(409);
    await send(reopened?.revision ?? 0).expect(201);

    expect(
      jsonBody<{ draft: unknown }>(await author.agent.get(draftUrl).expect(200)).draft,
    ).toBeNull();
    const after = jsonBody<OrderAdjustmentStateView>(
      await author.agent.get(`${BASE}/orders/${origin.id}/adjustment-state`).expect(200),
    );
    expect(after.draftGestures).not.toContain("delivered_correction");
  });
});
