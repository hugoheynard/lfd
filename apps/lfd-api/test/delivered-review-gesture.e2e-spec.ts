/**
 * E2E du **geste commercial porté par le bon, dans « Revoir le bon remis »**
 * (`documentation/comptabilite/facturation/plan-geste-sur-le-bon.md`, §§ 2.2 à
 * 2.5 et 5).
 *
 * Ce que seul le vrai serveur prouve, de la route de la revue à la facture du
 * mois et à son Factur-X :
 * - 50 → 30 au prix, 10 offerts, 10 à −50 % : le bon les porte, 50 restent
 *   livrés, aucune commande ne naît ; modifier, puis retirer par `[]`, rend
 *   les montants d'avant au centime ;
 * - validation à quatre yeux allumée et éteinte ;
 * - rouvrir, renvoyer les gestes en place et n'ajouter qu'un article en plus ;
 * - la limite de prix figée à la vente, et une commande sans trace de prix ;
 * - le droit jugé sur l'écart ; une commande facturée refuse tout ;
 * - l'ancien champ `gestures`, d'une page ou d'une proposition d'avant ;
 * - le geste d'un client ne touche pas la facture d'un autre.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import type {
  AdjustmentProposalOutcomeView,
  CreatedIdResponse,
  DeliveredReviewPreviewView,
  DeliveredReviewStateView,
} from "@lfd/contracts";

import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import {
  compiledSchematron,
  schematronFailures,
  SCHEMATRON_COMPILE_TIMEOUT_MS,
} from "../src/lafoliecoffee/accounting/domain/services/__tests__/en16931-schematron.js";
import {
  approve,
  BASE,
  CROISSANT,
  moneyOf,
  noteOf,
  remittedAccountOrder,
} from "./delivered-correction-scene.js";
import {
  invoiceOf,
  proposeReview,
  reviewPreviewOf,
  supplementNoteText,
} from "./delivered-review-scene.js";
import {
  emittedInvoiceOf,
  noteLinesOf,
  OFFERED,
  seedNoteGestures,
} from "./delivery-note-gestures-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { gestureReviewed, gestureTeam } from "./gesture-team-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { posePromotion, promotionTerms } from "./promotion-fixtures.js";
import { BAGUETTE_ARTISANE, PAIN_AU_CHOCOLAT } from "./substitution-scene.js";

/** 0,952 € HT le pain sandwich d'ORD-548. */
const CHAIN = 95_200;
const HALVED = 47_600;

let ctx: E2eContext;

beforeAll(async () => {
  compiledSchematron();
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
}, SCHEMATRON_COMPILE_TIMEOUT_MS);

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await ctx.prisma.catalogItem.update({
    where: { sku: CROISSANT },
    data: { priceMillicents: CHAIN },
  });
  ctx.app.get(PricingMaterialsCache).invalidate();
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);

function gesture(quantity: number, mode: string, value: number | null = null) {
  return { sku: CROISSANT, quantity, mode, value, reasonCode: "damaged_goods" };
}

const THIRTY_TEN_TEN = [gesture(10, "offered"), gesture(10, "percent", 5_000)];

async function possible(agent: ReturnType<typeof staff>, orderId: string, review: object) {
  const preview = await reviewPreviewOf(agent, orderId, review);
  if (preview.kind !== "possible") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  return preview;
}

/** La proposition seule : l'appelant choisit le code attendu. */
async function proposal(agent: ReturnType<typeof staff>, orderId: string, review: object) {
  const { seen } = await possible(agent, orderId, review);
  return agent
    .post(`${BASE}/orders/${orderId}/delivered-review/proposal`)
    .set(INTENT_KEY, freshIntent())
    .send({ ...review, reasonCode: "other", reason: "écrasés", seen });
}

async function stateOf(agent: ReturnType<typeof staff>, orderId: string) {
  return jsonBody<DeliveredReviewStateView>(
    await agent.get(`${BASE}/orders/${orderId}/delivered-review/state`).expect(200),
  );
}

async function quantitiesAndPrices(orderId: string) {
  return (await noteLinesOf(ctx, orderId)).map((line) => [line.quantity, line.unitPriceMillicents]);
}

/** Le bon, le solde, l'encaissement, la facture et son Factur-X : le même montant. */
async function expectAllAgree(orderId: string): Promise<number> {
  const note = await noteOf(ctx, orderId);
  const { dossier, xml } = await emittedInvoiceOf(ctx, orderId, [orderId]);
  expect(await moneyOf(ctx, orderId)).toEqual({
    billable: note.totalCents,
    collection: note.totalCents,
  });
  expect(dossier.invoice.totalCents).toBe(note.totalCents);
  expect(schematronFailures(xml)).toEqual([]);
  return dossier.invoice.vat.categories.reduce((sum, one) => sum + one.taxableBaseCents, 0);
}

describe("poser, modifier, retirer — de la route à la facture du mois", () => {
  it("🔴 50 → 30 au prix, 10 offerts, 10 à −50 % : 50 restent livrés, 33,32 € facturés, aucune commande ne naît", async () => {
    const members = await gestureTeam(ctx);
    const order = await remittedAccountOrder(ctx, 50);

    const preview = await possible(members.giver.agent, order.id, { noteGestures: THIRTY_TEN_TEN });
    expect(preview.figures).toMatchObject({
      beforeCents: 4_760,
      afterCents: 3_332,
      diffCents: -1_428,
      gestureCents: -1_428,
      remainderCents: 0,
    });
    expect(preview.figures?.lines).toMatchObject([
      {
        deliveredQuantity: 50,
        orderPriceQuantity: 30,
        orderPriceCents: 2_856,
        noteGestures: [
          { quantity: 10, mode: "offered", chainUnitMillicents: CHAIN, amountCents: 0 },
          { quantity: 10, unitPriceMillicents: HALVED, amountCents: 476 },
        ],
      },
    ]);
    await gestureReviewed(ctx, members, order.id, { noteGestures: THIRTY_TEN_TEN });

    expect(await quantitiesAndPrices(order.id)).toEqual([
      [30, CHAIN],
      [10, 0],
      [10, HALVED],
    ]);
    expect(await expectAllAgree(order.id)).toBe(3_332);
    expect(await ctx.prisma.orderSupplement.count()).toBe(0);
    const types = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: order.id },
      select: { type: true },
    });
    expect(types.map(({ type }) => type)).toContain("order.gestures_changed");
    expect(types.map(({ type }) => type)).not.toContain("order.gesture_recorded");
    expect(await supplementNoteText(ctx, order.id)).not.toContain("Non livré");
  });

  it("🔴 rouvrir montre l'état ; modifier, puis retirer par `[]`, rend les montants d'avant au centime", async () => {
    const members = await gestureTeam(ctx);
    const order = await remittedAccountOrder(ctx, 50);
    const before = await moneyOf(ctx, order.id);
    const linesBefore = await noteLinesOf(ctx, order.id);
    await gestureReviewed(ctx, members, order.id, { noteGestures: THIRTY_TEN_TEN });

    const state = await stateOf(members.author.agent, order.id);
    expect(state).toMatchObject({
      orderNumber: order.orderNumber,
      lines: [{ sku: CROISSANT, orderedQuantity: 50, deliveredQuantity: 50 }],
      noteGestures: [
        { quantity: 10, mode: "offered", reasonCode: "damaged_goods", unitPriceMillicents: 0 },
        { quantity: 10, mode: "percent", value: 5_000, unitPriceMillicents: HALVED },
      ],
      movableGestureOrders: [],
    });

    await gestureReviewed(ctx, members, order.id, {
      noteGestures: [gesture(5, "offered"), gesture(10, "percent", 5_000)],
    });
    expect((await quantitiesAndPrices(order.id)).map(([quantity]) => quantity)).toEqual([
      35, 5, 10,
    ]);

    await gestureReviewed(ctx, members, order.id, { noteGestures: [] });
    expect(await moneyOf(ctx, order.id)).toEqual(before);
    expect(await noteLinesOf(ctx, order.id)).toEqual(linesBefore);
    expect(await expectAllAgree(order.id)).toBe(4_760);
  });

  it("🔴 validation à quatre yeux éteinte : le geste s'applique aussitôt, et `[]` aussi", async () => {
    const { giver } = await gestureTeam(ctx);
    await ctx.prisma.orderPointageHold.create({
      data: {
        id: "pointage",
        holds: true,
        enabledFrom: new Date(daysAgo(30)),
        updatedAt: new Date(daysAgo(30)),
      },
    });
    await staff().put("/admin/accounting/settings/four-eyes").send({ enabled: false }).expect(204);
    const order = await remittedAccountOrder(ctx, 50);

    const posed = await proposal(giver.agent, order.id, { noteGestures: THIRTY_TEN_TEN });
    expect(posed.status).toBe(201);
    expect(jsonBody<AdjustmentProposalOutcomeView>(posed).applied).toBe(true);
    expect(await quantitiesAndPrices(order.id)).toHaveLength(3);

    const removed = await proposal(giver.agent, order.id, { noteGestures: [] });
    expect(jsonBody<AdjustmentProposalOutcomeView>(removed).applied).toBe(true);
    expect(await quantitiesAndPrices(order.id)).toEqual([[50, CHAIN]]);
  });

  it("🔴 geste, remplacement et article en plus dans une même revue : le geste reste sur le bon", async () => {
    const members = await gestureTeam(ctx);
    const origin = await remittedAccountOrder(ctx, 10);

    await gestureReviewed(ctx, members, origin.id, {
      replacements: [
        { replacedSku: CROISSANT, replacementSku: PAIN_AU_CHOCOLAT, replacementQuantity: 2 },
      ],
      corrections: [{ sku: CROISSANT, delivered: 8 }],
      extras: [{ sku: BAGUETTE_ARTISANE, quantity: 1 }],
      noteGestures: [gesture(3, "offered")],
      replacementPricing: "replacement",
    });

    const links = await ctx.prisma.orderSupplement.findMany({ select: { kind: true } });
    expect(links.map((link) => link.kind)).toEqual(["substitution"]);
    expect(await quantitiesAndPrices(origin.id)).toEqual([
      [5, CHAIN],
      [3, 0],
    ]);
  });

  it("🔴 une ligne à geste garde sa promotion, sur la facture et sur le bon", async () => {
    const members = await gestureTeam(ctx);
    await ctx.prisma.$executeRawUnsafe("SELECT public.bascule_des_promotions()");
    await posePromotion(staff(), promotionTerms());
    ctx.app.get(PricingMaterialsCache).invalidate();
    const origin = await remittedAccountOrder(ctx, 50);

    await gestureReviewed(ctx, members, origin.id, {
      noteGestures: [gesture(10, "percent", 5_000)],
    });

    const { dossier } = await emittedInvoiceOf(ctx, origin.id, [origin.id]);
    expect(dossier.invoice.lines.map((line) => line.priceDiscount?.labels)).toEqual([
      ["Promotion de printemps"],
      ["Promotion de printemps -15 %", "Geste commercial -50 %"],
    ]);
    const text = await supplementNoteText(ctx, origin.id);
    expect(text).toContain("Promotion de printemps -15 % · Geste commercial -50 %");
    expect(text).not.toContain("damaged");
  });
});

describe("« touché » se juge contre l'état vivant", () => {
  it("🔴 renvoyer les gestes en place et n'ajouter qu'un article : accepté, sans le droit du geste", async () => {
    const members = await gestureTeam(ctx);
    const order = await remittedAccountOrder(ctx, 50);
    await gestureReviewed(ctx, members, order.id, { noteGestures: THIRTY_TEN_TEN });
    const { contentVersion } = await noteOf(ctx, order.id);

    const proposalId = await proposeReview(members.author.agent, order.id, {
      noteGestures: [...THIRTY_TEN_TEN].reverse(),
      extras: [{ sku: BAGUETTE_ARTISANE, quantity: 1 }],
    });
    await approve(ctx, members.approver.agent, proposalId);

    expect((await noteOf(ctx, order.id)).contentVersion).toBe(contentVersion);
    expect(await ctx.prisma.orderSupplement.count({ where: { kind: "supplement" } })).toBe(1);
  });

  it("🔴 sans le droit « Geste commercial » : ni poser, ni modifier, ni retirer (403)", async () => {
    const members = await gestureTeam(ctx);
    const order = await remittedAccountOrder(ctx, 50);

    expect(
      (await proposal(members.author.agent, order.id, { noteGestures: THIRTY_TEN_TEN })).status,
    ).toBe(403);
    await gestureReviewed(ctx, members, order.id, { noteGestures: THIRTY_TEN_TEN });
    for (const noteGestures of [[gesture(1, "offered")], []]) {
      expect((await proposal(members.author.agent, order.id, { noteGestures })).status).toBe(403);
    }
    expect(await quantitiesAndPrices(order.id)).toHaveLength(3);
    expect(
      await ctx.prisma.accountingAdjustmentProposal.count({ where: { status: "pending" } }),
    ).toBe(0);
  });

  it("🔴 l'état a bougé entre la proposition et la validation : refusé, le geste posé depuis reste", async () => {
    const members = await gestureTeam(ctx);
    const order = await remittedAccountOrder(ctx, 50);
    const extras = [{ sku: BAGUETTE_ARTISANE, quantity: 1 }];
    // Sans le droit : `[]` ne change rien, le bon n'a pas de geste.
    const proposalId = await proposeReview(members.author.agent, order.id, {
      noteGestures: [],
      extras,
    });
    await seedNoteGestures(ctx, order.id, [{ quantity: 10, gesture: OFFERED }]);

    const refused = await members.approver.agent
      .post(`${BASE}/proposals/${proposalId}/approval`)
      .set(INTENT_KEY, freshIntent())
      .expect(409);

    expect(JSON.stringify(refused.body)).toContain("ont changé depuis l'aperçu");
    expect(await quantitiesAndPrices(order.id)).toEqual([
      [40, CHAIN],
      [10, 0],
    ]);
  });
});

describe("la limite de prix figée à la vente", () => {
  /** Une limite à 60 % du prix, en vigueur avant la passation. */
  async function floorAt(basisPoints: number): Promise<void> {
    await staff()
      .put("/admin/pricing/floors")
      .set(INTENT_KEY, freshIntent())
      .send({ scope: { type: "global", id: null }, mode: "percent", value: basisPoints })
      .expect(204);
    await ctx.prisma.priceFloor.updateMany({ data: { validFrom: new Date(daysAgo(30)) } });
    ctx.app.get(PricingMaterialsCache).invalidate();
  }

  const refusalOf = (preview: DeliveredReviewPreviewView) =>
    preview.kind === "refused" ? { code: preview.code, message: preview.message } : null;

  it("🔴 un geste pile à la limite passe, se modifie, et un cran de plus est refusé, article nommé", async () => {
    const { giver, ...rest } = await gestureTeam(ctx);
    const members = { giver, ...rest };
    await floorAt(6_000);
    const order = await remittedAccountOrder(ctx, 50);

    const tooMuch = refusalOf(
      await reviewPreviewOf(giver.agent, order.id, {
        noteGestures: [gesture(10, "percent", 5_000)],
      }),
    );
    expect(tooMuch?.code).toBe("delivery_notes.gesture.below_price_limit");
    expect(tooMuch?.message).toContain("au plus −40 % sur « Croissant");
    await gestureReviewed(ctx, members, order.id, {
      noteGestures: [gesture(10, "percent", 4_000)],
    });
    expect(await quantitiesAndPrices(order.id)).toEqual([
      [40, CHAIN],
      [10, 57_120],
    ]);

    // La limite d'aujourd'hui a bougé : celle de la vente fait foi.
    await ctx.prisma.priceFloor.deleteMany();
    ctx.app.get(PricingMaterialsCache).invalidate();
    expect(
      refusalOf(
        await reviewPreviewOf(giver.agent, order.id, {
          noteGestures: [gesture(10, "percent", 4_001)],
        }),
      )?.code,
    ).toBe("delivery_notes.gesture.below_price_limit");
    await gestureReviewed(ctx, members, order.id, {
      noteGestures: [gesture(12, "percent", 4_000)],
    });
    expect((await quantitiesAndPrices(order.id))[1]).toEqual([12, 57_120]);
  });

  it("🔴 un prix déjà à sa limite le dit ; une commande sans trace de prix aussi", async () => {
    const { giver } = await gestureTeam(ctx);
    await floorAt(10_000);
    const order = await remittedAccountOrder(ctx, 50);
    const review = { noteGestures: [gesture(1, "percent", 100)] };

    const atLimit = refusalOf(await reviewPreviewOf(giver.agent, order.id, review));
    expect(atLimit?.code).toBe("delivery_notes.gesture.at_price_limit");
    expect(atLimit?.message).not.toContain("au plus");

    // Une commande d'avant la trace de prix : aucune route ne sait plus l'écrire.
    await ctx.prisma.$executeRaw`
      UPDATE "public"."order_lines" SET "pricing_steps" = NULL, "pricing_floor" = NULL
      WHERE "order_id" = ${order.id}`;
    expect(refusalOf(await reviewPreviewOf(giver.agent, order.id, review))?.code).toBe(
      "delivery_notes.gesture.price_limit_unknown",
    );
  });
});

describe("ce qui est refusé", () => {
  it("🔴 une commande facturée refuse de poser, modifier ou retirer", async () => {
    const members = await gestureTeam(ctx);
    const order = await remittedAccountOrder(ctx, 50);
    await gestureReviewed(ctx, members, order.id, { noteGestures: THIRTY_TEN_TEN });
    await ctx.prisma.orderCollection.update({
      where: { orderId: order.id },
      data: {
        state: "settled_otherwise",
        settledNote: "réglé par virement",
        settledByStaffId: members.author.id,
      },
    });

    for (const noteGestures of [[gesture(1, "offered")], []]) {
      expect(await reviewPreviewOf(members.giver.agent, order.id, { noteGestures })).toMatchObject({
        kind: "refused",
        code: "delivery_notes.correction.engaged",
      });
    }
  });

  it("🔴 une page ouverte avant la bascule envoie `gestures` : refusé, « rechargez la page »", async () => {
    const { giver } = await gestureTeam(ctx);
    const order = await remittedAccountOrder(ctx, 50);
    const legacy = { gestures: [gesture(10, "offered")] };

    const preview = await reviewPreviewOf(giver.agent, order.id, legacy);
    expect(preview).toMatchObject({
      kind: "refused",
      code: "accounting.adjustments.legacy_review_gestures",
    });
    const { seen } = await possible(giver.agent, order.id, {
      noteGestures: [gesture(10, "offered")],
    });
    const response = await giver.agent
      .post(`${BASE}/orders/${order.id}/delivered-review/proposal`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...legacy, reasonCode: "other", reason: "écrasés", seen })
      .expect(409);
    expect(JSON.stringify(response.body)).toContain("Rechargez la page");
  });

  it("🔴 une proposition d'avant, en attente : sa validation la clôt avec le geste de sortie", async () => {
    const members = await gestureTeam(ctx);
    const order = await remittedAccountOrder(ctx, 50);
    const proposalId = await proposeReview(members.giver.agent, order.id, {
      noteGestures: [gesture(10, "offered")],
    });
    // Le document qu'une proposition d'avant la bascule a rangé : aucune route ne l'écrit plus.
    const { payload } = await ctx.prisma.accountingAdjustmentProposal.findUniqueOrThrow({
      where: { id: proposalId },
    });
    if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("La proposition ne range pas son document.");
    }
    const { noteGestures, ...older } = payload;
    await ctx.prisma.accountingAdjustmentProposal.update({
      where: { id: proposalId },
      data: { payload: { ...older, gestures: noteGestures ?? [] } },
    });

    const refused = await members.approver.agent
      .post(`${BASE}/proposals/${proposalId}/approval`)
      .set(INTENT_KEY, freshIntent())
      .expect(409);

    expect(JSON.stringify(refused.body)).toContain("Refaites la revue du bon");
    expect(await quantitiesAndPrices(order.id)).toEqual([[50, CHAIN]]);
    expect(await ctx.prisma.orderSupplement.count()).toBe(0);
  });
});

describe("le brouillon et la proposition", () => {
  it("🔴 `[]` se range et se relit dans le brouillon, absent le reste", async () => {
    const { giver } = await gestureTeam(ctx);
    const order = await remittedAccountOrder(ctx, 50);
    const url = `${BASE}/orders/${order.id}/delivered-review/draft`;

    await giver.agent
      .put(url)
      .send({ revision: 0, payload: { noteGestures: [], movedGestureOrders: [] } })
      .expect(200);
    const draft = await giver.agent.get(url).expect(200);
    expect(draft.body).toMatchObject({
      draft: { payload: { noteGestures: [], movedGestureOrders: [] } },
    });
  });

  it("le second validateur lit l'état voulu et celui d'avant", async () => {
    const members = await gestureTeam(ctx);
    const order = await remittedAccountOrder(ctx, 50);
    await gestureReviewed(ctx, members, order.id, { noteGestures: THIRTY_TEN_TEN });
    const response = await proposal(members.giver.agent, order.id, { noteGestures: [] });
    const { id } = jsonBody<CreatedIdResponse>(response);

    const list = await members.approver.agent
      .get(`${BASE}/proposals`)
      .query({ status: "pending" })
      .expect(200);

    expect(list.body).toMatchObject({
      proposals: [
        {
          id,
          act: {
            noteGestures: [],
            seen: { noteGestures: { before: [{ quantity: 10 }, { quantity: 10 }], after: [] } },
          },
        },
      ],
    });
  });
});

describe("le mur", () => {
  it("🔴 le geste d'un client reste sur sa facture : celle d'un autre ne bouge pas", async () => {
    const members = await gestureTeam(ctx);
    const mine = await remittedAccountOrder(ctx, 10);
    const other = await remittedAccountOrder(ctx, 10);
    const otherBefore = await invoiceOf(ctx, other.id, [other.id]);

    await gestureReviewed(ctx, members, mine.id, { noteGestures: [gesture(5, "offered")] });

    expect(await invoiceOf(ctx, other.id, [other.id])).toEqual(otherBefore);
    expect((await stateOf(members.giver.agent, other.id)).noteGestures).toEqual([]);
  });
});
