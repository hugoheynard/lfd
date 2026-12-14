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
import type {
  CreatedIdResponse,
  DeliveredReviewPreviewView,
  OrderAdjustmentStateView,
} from "@lfd/contracts";

import { MonthlyInvoicingReader } from "../src/lafoliecoffee/accounting/domain/ports/monthly-invoicing.reader.js";
import { simulateInvoiceDossier } from "../src/lafoliecoffee/accounting/domain/services/invoice-dossier.js";
import {
  approve,
  BASE,
  CROISSANT,
  previewOf,
  propose,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import { supplementStateOf } from "./delivered-supplement-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { PAIN_AU_CHOCOLAT } from "./substitution-scene.js";

type Agent = ReturnType<E2eContext["asSub"]>;

/** Le pain aux raisins du semis, au taux du croissant : l'article en plus. */
const PAIN_AUX_RAISINS = "VIE-004-1";
const LOCKED = "delivery_notes.original_price_locked";
const DAY_MS = 24 * 60 * 60 * 1000;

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

/** 4 croissants partis sur 5, dont 2 remplacés par 2 pains au chocolat, au prix d'origine. */
const REVIEW = {
  corrections: [{ sku: CROISSANT, delivered: 4 }],
  replacements: [
    {
      replacedSku: CROISSANT,
      replacedQuantity: 2,
      replacementSku: PAIN_AU_CHOCOLAT,
      replacementQuantity: 2,
      reason: { code: "substitution_not_declared", text: "plus de croissants" },
    },
  ],
  replacementPricing: "as_ordered",
};

const EXTRAS_ONLY = { extras: [{ sku: PAIN_AUX_RAISINS, quantity: 1 }] };

async function reviewPreviewOf(
  agent: Agent,
  orderId: string,
  review: object,
): Promise<DeliveredReviewPreviewView> {
  return jsonBody<DeliveredReviewPreviewView>(
    await agent.post(`${BASE}/orders/${orderId}/delivered-review/preview`).send(review).expect(200),
  );
}

async function proposeReview(agent: Agent, orderId: string, review: object): Promise<string> {
  const preview = await reviewPreviewOf(agent, orderId, review);
  if (preview.kind !== "possible") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  const response = await agent
    .post(`${BASE}/orders/${orderId}/delivered-review/proposal`)
    .set(INTENT_KEY, freshIntent())
    .send({ ...review, reasonCode: "shortfall_not_declared", reason: "", seen: preview.seen })
    .expect(201);
  return jsonBody<CreatedIdResponse>(response).id;
}

/** La facture du mois de ces commandes, par la lecture et le calcul mêmes de la facture. */
async function invoiceOf(originId: string, orderIds: readonly string[]) {
  const settled = await supplementStateOf(ctx, originId);
  const day = new Date(`${settled.settledOn?.toISOString().slice(0, 10) ?? ""}T00:00:00.000Z`);
  const billable = await ctx.app
    .get(MonthlyInvoicingReader)
    .uninvoicedOrders(new Date(day.getTime() - DAY_MS), new Date(day.getTime() + DAY_MS));
  const orders = billable.filter((order) => orderIds.includes(order.orderId));
  expect(orders).toHaveLength(orderIds.length);
  const { invoice } = simulateInvoiceDossier(orders.map((order) => order.frozen));
  return {
    categories: invoice.vat.categories.map(({ rate, taxableBaseCents, vatCents }) => ({
      rate,
      taxableBaseCents,
      vatCents,
    })),
    totalCents: invoice.totalCents,
  };
}

/** Une revue proposée puis validée par une autre personne : rend le complément créé. */
async function reviewed(
  orderId: string,
  { author, approver }: Awaited<ReturnType<typeof team>>,
  review: object = REVIEW,
): Promise<string> {
  const proposalId = await proposeReview(author.agent, orderId, review);
  const approval = await approve(ctx, approver.agent, proposalId);
  const supplementId = approval.result["supplementOrderId"];
  if (typeof supplementId !== "string") {
    throw new TypeError("La validation n'a pas rendu le complément créé.");
  }
  return supplementId;
}

describe("« Revoir le bon remis » — le livré corrigé et le remplacement en un geste", () => {
  it("🔴 la facture est, au centime, celle du seul livré corrigé : les remplaçants au prix des croissants", async () => {
    const members = await team(ctx);
    const { author, approver } = members;
    // Le témoin : la même commande, corrigée seule à 4 par l'ancien geste.
    const witness = await remittedAccountOrder(ctx, 5);
    const { proposalId } = await propose(author.agent, witness.id, 4);
    await approve(ctx, approver.agent, proposalId);
    const expected = await invoiceOf(witness.id, [witness.id]);

    const origin = await remittedAccountOrder(ctx, 5);
    const supplementId = await reviewed(origin.id, members);
    const after = await invoiceOf(origin.id, [origin.id, supplementId]);

    expect(after.categories).toEqual(expected.categories);
    expect(after.totalCents).toBe(expected.totalCents);
  });

  it("🔴 la trace garde le motif propre de la ligne remplacée", async () => {
    const origin = await remittedAccountOrder(ctx, 5);
    await reviewed(origin.id, await team(ctx));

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
    const { author, approver } = members;
    const witness = await remittedAccountOrder(ctx, 5);
    const { proposalId } = await propose(author.agent, witness.id, 4);
    await approve(ctx, approver.agent, proposalId);

    const origin = await remittedAccountOrder(ctx, 5);
    const mainId = await reviewed(origin.id, members, { ...REVIEW, ...EXTRAS_ONLY });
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

    // Le témoin corrigé seul, plus le même article en plus : ce que la revue doit facturer.
    const expected = await invoiceOf(witness.id, [witness.id, extrasId]);
    const after = await invoiceOf(origin.id, [origin.id, mainId, extrasId]);
    expect(after.categories).toEqual(expected.categories);
    expect(after.totalCents).toBe(expected.totalCents);
  });
});

describe("le verrou du prix d'origine", () => {
  it("🔴 un bon qui porte un remplacement au prix d'origine refuse le livré et le remplacement, accepte un article en plus", async () => {
    const members = await team(ctx);
    const { author } = members;
    const origin = await remittedAccountOrder(ctx, 5);
    await reviewed(origin.id, members);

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
    await reviewed(origin.id, members);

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

  it("un champ du lot suivant (laissé au client) est refusé par la forme", async () => {
    const { author } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    await author.agent
      .post(`${BASE}/orders/${origin.id}/delivered-review/preview`)
      .send({
        ...REVIEW,
        replacements: REVIEW.replacements.map((line) => ({ ...line, originalKept: true })),
      })
      .expect(400);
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
