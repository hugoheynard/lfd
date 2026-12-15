/**
 * E2E : **ramener un complément « geste commercial » sur le bon de son origine**
 * (`documentation/comptabilite/facturation/plan-geste-sur-le-bon.md`, § 4.2) —
 * ORD-788 et ORD-790 sur ORD-548.
 *
 * Ce que seul le vrai SQL prouve :
 * - un complément à −50 % et un offert, ramenés en une fois : une seule
 *   commande facturée pour les trois, au total d'avant ; volumes et chiffre
 *   d'affaires comptés une fois ; l'encours juste ; leur encaissement fermé ;
 * - aucun `order.cancelled`, aucun e-mail ; le réconciliateur se tait ;
 * - l'espace client ne les montre plus ; le back-office les dit repris ;
 * - les gestes ramenés se modifient dans la même saisie ;
 * - les refus : facturé, corrigé, visé par une proposition, d'un autre client ;
 * - le droit du geste, toujours exigé.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import type {
  AdminOrdersPage,
  AdminOrderView,
  DeliveredReviewStateView,
  OrderView,
} from "@lfd/contracts";

import { CustomerSheetReader } from "../src/lafoliecoffee/account/domain/ports/customer-sheet.reader.js";
import type { DeliveryNoteReconciliationReport } from "../src/lafoliecoffee/delivery-notes/application/commands/reconcile-delivery-notes.command.js";
import { CounterAccountOutstandingReader } from "../src/lafoliecoffee/orders/domain/ports/counter-account-outstanding.reader.js";
import { CustomerVolumeReader } from "../src/lafoliecoffee/pricing/domain/ports/customer-volume.reader.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import {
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
import { emittedInvoiceOf, noteLinesOf } from "./delivery-note-gestures-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { gestureReviewed, gestureTeam } from "./gesture-team-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { legacyGestureOrder } from "./legacy-gesture-order-scene.js";
import { PAIN_AU_CHOCOLAT } from "./substitution-scene.js";

const CHAIN = 95_200;
const HALVED = 47_600;

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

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

/** 20 croissants, dont 10 partis à −50 % sur un complément et 10 offerts sur un autre, et 4 pains. */
async function legacyScene() {
  const members = await gestureTeam(ctx);
  const origin = await remittedAccountOrder(ctx, 20, [{ sku: PAIN_AU_CHOCOLAT, quantity: 4 }]);
  const halved = await legacyGestureOrder(ctx, origin.id, members, { quantity: 10 });
  const offered = await legacyGestureOrder(ctx, origin.id, members, {
    quantity: 10,
    offered: true,
  });
  const { companyId } = await ctx.prisma.order.findUniqueOrThrow({ where: { id: origin.id } });
  return { members, origin, halved, offered, companyId: companyId ?? "" };
}

async function croissantsOf(orderId: string) {
  return (await noteLinesOf(ctx, orderId))
    .filter((line) => line.sku === CROISSANT)
    .map((line) => [line.quantity, line.unitPriceMillicents]);
}

async function stateOf(orderId: string): Promise<DeliveredReviewStateView> {
  return jsonBody<DeliveredReviewStateView>(
    await staff().get(`${BASE}/orders/${orderId}/delivered-review/state`).expect(200),
  );
}

describe("ramener un complément à −50 % et un offert", () => {
  it("🔴 le bon porte les gestes ; une seule commande facturée, au total d'avant", async () => {
    const { members, origin, halved, offered } = await legacyScene();
    const before = await invoiceOf(ctx, origin.id, [origin.id, halved.id, offered.id]);
    const state = await stateOf(origin.id);
    expect(state.lines.map((line) => line.deliveredQuantity)).toEqual([0, 4]);
    expect(state.movableGestureOrders).toMatchObject([
      {
        orderId: halved.id,
        orderNumber: halved.number,
        totalHtCents: 476,
        gestures: [{ quantity: 10, mode: "percent", value: 5_000 }],
        refusal: null,
      },
      { orderId: offered.id, totalCents: 0, gestures: [{ mode: "offered" }], refusal: null },
    ]);

    const review = { movedGestureOrders: [halved.id, offered.id] };
    const preview = await reviewPreviewOf(members.giver.agent, origin.id, review);
    if (preview.kind !== "possible") {
      throw new Error(`Aperçu refusé : ${preview.message}`);
    }
    expect(preview.seen.movedGestureOrders).toMatchObject([
      { orderNumber: halved.number, totalHtCents: 476 },
      { orderNumber: offered.number, totalHtCents: 0 },
    ]);
    // TTC, trois bons arrondissent chacun leur TVA : l'écart d'un centime se montre.
    expect(Math.abs(preview.totalBeforeCents - preview.totalAfterCents)).toBeLessThanOrEqual(1);
    expect(preview.figures).toMatchObject({ diffCents: 0, remainderCents: 0 });
    await gestureReviewed(ctx, members, origin.id, review);

    expect(await croissantsOf(origin.id)).toEqual([
      [10, HALVED],
      [10, 0],
    ]);
    const { dossier } = await emittedInvoiceOf(ctx, origin.id, [origin.id]);
    expect(dossier.invoice.totalCents).toBe(before.totalCents);
    expect(dossier.differenceCents).toBe(0);
    for (const { id } of [halved, offered]) {
      await expect(emittedInvoiceOf(ctx, origin.id, [id])).rejects.toThrow();
      expect(await ctx.prisma.order.findUniqueOrThrow({ where: { id } })).toMatchObject({
        status: "cancelled",
        cancellationObservedCause: "duplicate",
        cancellationKeptOrderId: origin.id,
        cancelledByKind: "staff",
        cancelledBy: members.giver.id,
        paymentStatus: "not_required",
      });
    }
    expect((await stateOf(origin.id)).movableGestureOrders).toEqual([]);
  });

  it("🔴 volumes et chiffre d'affaires comptés une fois, l'encours est ce que le client doit", async () => {
    const { members, origin, halved, offered, companyId } = await legacyScene();
    await ctx.prisma.orderCollection.create({
      data: { orderId: halved.id, state: "due", amountCents: 502, updatedAt: new Date() },
    });
    const { totalCents } = await ctx.prisma.order.findUniqueOrThrow({ where: { id: origin.id } });

    await gestureReviewed(ctx, members, origin.id, {
      movedGestureOrders: [halved.id, offered.id],
    });

    const window = { from: new Date(daysAgo(30)), to: new Date(daysAgo(-1)) };
    expect(
      await ctx.app.get(CustomerVolumeReader).volumesFor(companyId, [CROISSANT], window),
    ).toEqual(new Map([[CROISSANT, 20]]));
    const sheet = await ctx.app.get(CustomerSheetReader).read(companyId, new Date());
    expect(JSON.stringify(sheet)).toContain(`"totalSpentCents":${String(totalCents)}`);
    const { billable } = await moneyOf(ctx, origin.id);
    expect(
      (await ctx.app.get(CounterAccountOutstandingReader).outstandingOf([companyId])).get(
        companyId,
      ),
    ).toBe(billable);
    const collections = await ctx.prisma.orderCollection.findMany({
      where: { orderId: { in: [halved.id, offered.id] } },
      select: { orderId: true, state: true },
    });
    expect(collections).toEqual([{ orderId: halved.id, state: "cancelled" }]);
  });

  it("🔴 ni `order.cancelled`, ni e-mail ; un fait par complément ; le réconciliateur se tait", async () => {
    const { members, origin, halved, offered } = await legacyScene();
    const moved = [halved.id, offered.id];
    const mailsBefore = await ctx.prisma.mailRequest.count();

    await gestureReviewed(ctx, members, origin.id, { movedGestureOrders: moved });

    expect(
      await ctx.prisma.outboxMessage.count({ where: { type: { contains: "cancelled" } } }),
    ).toBe(0);
    expect(await ctx.prisma.mailRequest.count()).toBe(mailsBefore);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: { in: moved }, type: { startsWith: "order." } },
      select: { subjectId: true, type: true },
    });
    expect(facts.filter((fact) => fact.type !== "order.supplement_recorded")).toEqual(
      expect.arrayContaining(
        moved.map((subjectId) => ({ subjectId, type: "order.gesture_moved_to_note" })),
      ),
    );
    expect(facts.map((fact) => fact.type)).not.toContain("order.cancelled");

    expect((await noteOf(ctx, halved.id)).status).toBe("handed_over");
    const report = jsonBody<DeliveryNoteReconciliationReport>(
      await staff().post("/admin/delivery-notes/reconcile").expect(200),
    );
    expect(report).toMatchObject({ created: 0, advanced: 0, voided: 0, completed: 0, failed: 0 });
    expect(report.unrepaired).toEqual([]);
    expect(report.terms.gaps).toEqual([]);
    expect(report.billing.gaps).toEqual([]);
    expect(report.billing.corrected).toBe(0);
  });

  it("🔴 le client ne les voit plus ; le back-office les dit repris ; le bon ne renvoie plus à eux", async () => {
    const { members, origin, halved, offered, companyId } = await legacyScene();
    const { user } = await ctx.prisma.membership.findFirstOrThrow({
      where: { companyId },
      select: { user: { select: { auth0Sub: true } } },
    });
    const customer = ctx.asSub(user.auth0Sub ?? "");
    const listed = async () =>
      jsonBody<readonly OrderView[]>(
        await customer.get(`/companies/${companyId}/orders`).expect(200),
      ).map((order) => order.id);
    expect(await listed()).toHaveLength(3);
    await customer.get(`/orders/${halved.id}`).expect(200);

    await gestureReviewed(ctx, members, origin.id, {
      movedGestureOrders: [halved.id, offered.id],
    });

    expect(await listed()).toEqual([origin.id]);
    await customer.get(`/orders/${halved.id}`).expect(404);
    await customer.get(`/orders/${halved.id}/delivery-note.pdf`).expect(404);
    await customer.get(`/orders/${origin.id}`).expect(200);

    const page = jsonBody<AdminOrdersPage>(await staff().get("/admin/orders").expect(200));
    expect(page.rows.map((row) => [row.id, row.status, row.movedToOrderNumber ?? null])).toEqual(
      expect.arrayContaining([
        [halved.id, "cancelled", origin.orderNumber],
        [offered.id, "cancelled", origin.orderNumber],
        [origin.id, "fulfilled", null],
      ]),
    );
    const sheet = jsonBody<AdminOrderView>(
      await staff().get(`/admin/orders/${origin.id}`).expect(200),
    );
    expect(sheet.adjustments).toMatchObject({ role: "origin", supplements: [] });
    const corrections =
      sheet.adjustments?.role === "origin" ? sheet.adjustments.corrections : undefined;
    const croissants = corrections?.map((one) => one.articles?.find((a) => a.sku === CROISSANT));
    const held = (order: typeof halved) => ({
      orderId: order.id,
      orderNumber: order.number,
      quantity: 10,
      movedToNote: true,
    });
    expect(croissants).toMatchObject([
      { ordered: 20, delivered: 10, gestures: [held(halved)] },
      { ordered: 20, delivered: 0, gestures: [held(halved), held(offered)] },
      {
        ordered: 20,
        delivered: 20,
        noteGestures: [
          { quantity: 10, mode: "percent", value: 5_000 },
          { quantity: 10, mode: "offered" },
        ],
      },
    ]);
    expect(croissants?.[2]).not.toHaveProperty("gestures");
    const moved = jsonBody<AdminOrderView>(
      await staff().get(`/admin/orders/${halved.id}`).expect(200),
    );
    expect(moved.adjustments).toMatchObject({
      role: "supplement",
      origin: { orderId: origin.id, orderNumber: origin.orderNumber },
      movedToNote: true,
    });
    // L'espace client : ni correction, ni motif, ni geste de l'équipe.
    const own = await customer.get(`/orders/${origin.id}`).expect(200);
    expect(JSON.stringify(own.body)).not.toMatch(
      /adjustments|noteGestures|movedToNote|reasonCode|Article abîmé/u,
    );
    const paper = await supplementNoteText(ctx, origin.id);
    expect(paper).toContain("Geste commercial offert");
    expect(paper).not.toContain(halved.number);
    expect(await supplementNoteText(ctx, halved.id)).toContain(
      `Geste commercial sur la commande ${origin.orderNumber}`,
    );
  });
});

describe("dans la même saisie", () => {
  it("🔴 un geste ramené se réduit d'un coup ; un second complément reste à ramener", async () => {
    const { members, origin, halved, offered } = await legacyScene();

    await gestureReviewed(ctx, members, origin.id, {
      movedGestureOrders: [halved.id],
      noteGestures: [
        {
          sku: CROISSANT,
          quantity: 4,
          mode: "percent",
          value: 5_000,
          reasonCode: "damaged_goods",
        },
      ],
    });

    expect(await croissantsOf(origin.id)).toEqual([
      [6, CHAIN],
      [4, HALVED],
    ]);
    expect((await stateOf(origin.id)).movableGestureOrders.map((order) => order.orderId)).toEqual([
      offered.id,
    ]);
  });

  it("deux compléments du même geste s'additionnent sur le bon", async () => {
    const members = await gestureTeam(ctx);
    const origin = await remittedAccountOrder(ctx, 20);
    const first = await legacyGestureOrder(ctx, origin.id, members, { quantity: 5 });
    const second = await legacyGestureOrder(ctx, origin.id, members, { quantity: 3 });

    await gestureReviewed(ctx, members, origin.id, { movedGestureOrders: [first.id, second.id] });

    expect(await croissantsOf(origin.id)).toEqual([
      [12, CHAIN],
      [8, HALVED],
    ]);
  });

  it("🔴 ajouter un article en plus sans le demander ne déplace rien", async () => {
    const { members, origin, halved } = await legacyScene();

    await gestureReviewed(ctx, members, origin.id, {
      extras: [{ sku: PAIN_AU_CHOCOLAT, quantity: 1 }],
      noteGestures: [],
    });

    expect((await ctx.prisma.order.findUniqueOrThrow({ where: { id: halved.id } })).status).toBe(
      "fulfilled",
    );
  });
});

describe("les refus", () => {
  it("🔴 sans le droit du geste : 403, rien n'a bougé", async () => {
    const { members, origin, halved } = await legacyScene();
    const review = { movedGestureOrders: [halved.id] };
    const preview = await reviewPreviewOf(members.author.agent, origin.id, review);
    if (preview.kind !== "possible") {
      throw new Error(`Aperçu refusé : ${preview.message}`);
    }

    await members.author.agent
      .post(`${BASE}/orders/${origin.id}/delivered-review/proposal`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...review, reasonCode: "other", reason: "écrasés", seen: preview.seen })
      .expect(403);
  });

  it("🔴 l'origine ou le complément réglé : refusé, en nommant lequel", async () => {
    const { members, origin, halved } = await legacyScene();
    const review = { movedGestureOrders: [halved.id] };
    const settled = {
      state: "settled_otherwise" as const,
      settledNote: "réglé par virement",
      settledByStaffId: members.author.id,
    };
    const onOrigin = await ctx.prisma.orderCollection.findUniqueOrThrow({
      where: { orderId: origin.id },
    });
    await ctx.prisma.orderCollection.upsert({
      where: { orderId: halved.id },
      create: { orderId: halved.id, amountCents: 502, updatedAt: new Date(), ...settled },
      update: settled,
    });

    const onSupplement = await reviewPreviewOf(members.giver.agent, origin.id, review);
    expect(onSupplement).toMatchObject({
      kind: "refused",
      code: "delivery_notes.moved_gesture.engaged",
    });
    expect(JSON.stringify(onSupplement)).toContain(halved.number);

    await ctx.prisma.orderCollection.delete({ where: { orderId: halved.id } });
    await ctx.prisma.orderCollection.update({
      where: { orderId: onOrigin.orderId },
      data: settled,
    });
    expect(await reviewPreviewOf(members.giver.agent, origin.id, review)).toMatchObject({
      kind: "refused",
      code: "delivery_notes.correction.engaged",
    });
  });

  it("🔴 un complément corrigé depuis, ou visé par une proposition vivante", async () => {
    const { members, origin, halved, offered } = await legacyScene();
    await proposeReview(members.author.agent, halved.id, {
      corrections: [{ sku: CROISSANT, delivered: 9 }],
    });
    const refusalOn = async (orderId: string) =>
      reviewPreviewOf(members.giver.agent, origin.id, { movedGestureOrders: [orderId] });

    expect(await refusalOn(halved.id)).toMatchObject({
      code: "delivery_notes.moved_gesture.proposal_pending",
    });
    const pending = await ctx.prisma.accountingAdjustmentProposal.findFirstOrThrow({
      where: { orderId: halved.id },
    });
    await members.approver.agent
      .post(`${BASE}/proposals/${pending.id}/approval`)
      .set(INTENT_KEY, freshIntent())
      .expect(200);
    expect(await refusalOn(halved.id)).toMatchObject({
      code: "delivery_notes.moved_gesture.corrected",
    });
    expect(await refusalOn(offered.id)).toMatchObject({ kind: "possible" });
  });

  it("🔴 le mur : le complément d'un autre client n'est pas de cette commande", async () => {
    const { members, halved } = await legacyScene();
    const other = await remittedAccountOrder(ctx, 10);

    expect(
      await reviewPreviewOf(members.giver.agent, other.id, { movedGestureOrders: [halved.id] }),
    ).toMatchObject({ kind: "refused", code: "delivery_notes.moved_gesture.unknown" });
    expect((await stateOf(other.id)).movableGestureOrders).toEqual([]);
  });
});
