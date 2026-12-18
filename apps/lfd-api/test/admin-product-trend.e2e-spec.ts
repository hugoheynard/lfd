/**
 * E2E de **l'évolution d'un produit, de ses clients et de ce qui dort**
 * (`documentation/commandes/plan-analytics-produit.md`, Q2 et Q3).
 *
 * Ce que seul le vrai Postgres prouve : le périmètre est celui du chiffre
 * d'affaires (une commande annulée, offerte ou réglée à la caisse de la
 * boutique ne compte pas), un SKU inconnu rend 404, et la santé du catalogue
 * distingue le jamais commandé de l'endormi sur le catalogue servi.
 */
import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";
import type {
  DormantProductsView,
  ProductClientsView,
  ProductTrendView,
} from "@lfd/backoffice-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { Clock } from "../src/platform/time/clock.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { staffWith, stubAdminVerifier } from "./operations-at-commerce-scene.js";
import {
  pickupSite,
  placeOrder,
  placeOrderForCustomer,
  type PlacedTestOrder,
} from "./order-factory.js";
import { placedAtShopTill } from "./sales-export-scene.js";

const PRODUCTS = "/admin/growth/products";
const CROISSANT = "VIE-001-1";
const OTHER = "VIE-002-1";
const BREAD = "PAI-001-1";
/** Ni commandé, ni au catalogue. */
const UNKNOWN = "XXX-999-9";

let ctx: E2eContext;
let seq = 0;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: AdminTokenVerifier, value: stubAdminVerifier }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function dayAgo(days: number): string {
  return addDays(instantToLocal(ctx.app.get(Clock).now()).day, -days);
}

function morningOf(days: number): Date {
  const instant = localToInstant(dayAgo(days), "08:30");
  if (instant === null) {
    throw new Error("8 h 30 existe tous les jours à Paris");
  }
  return instant;
}

async function proCompany(): Promise<{ readonly companyId: string; readonly buyerId: string }> {
  seq += 1;
  const buyer = await createUser(ctx.prisma, {
    auth0Sub: `auth0|product-trend-${String(seq)}`,
    email: `product-trend-${String(seq)}@example.test`,
  });
  const company = await createCompany(ctx.prisma, { enseigne: `Client ${String(seq)}` });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: ["monthly"], status: "active" },
  });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  return { companyId: company.id, buyerId: buyer.id };
}

async function proOrder(
  daysAgo: number,
  lines: readonly { sku: string; quantity: number }[],
  pro?: { readonly companyId: string; readonly buyerId: string },
): Promise<PlacedTestOrder> {
  const buyer = pro ?? (await proCompany());
  return placeOrder(ctx, {
    buyerUserId: buyer.buyerId,
    companyId: buyer.companyId,
    settlement: "account",
    placedAt: morningOf(daysAgo),
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    lines,
  });
}

async function lineHt(orderId: string, sku: string): Promise<number> {
  const line = await ctx.prisma.orderLine.findFirstOrThrow({
    where: { orderId, sku },
    select: { lineTotalCents: true },
  });
  return line.lineTotalCents;
}

async function trend(sku: string, grain = "day"): Promise<ProductTrendView> {
  return jsonBody<ProductTrendView>(
    await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}/${sku}/bars?grain=${grain}`).expect(200),
  );
}

async function clients(sku: string): Promise<ProductClientsView> {
  return jsonBody<ProductClientsView>(
    await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}/${sku}/clients?period=30`).expect(200),
  );
}

async function dormant(query = ""): Promise<DormantProductsView> {
  return jsonBody<DormantProductsView>(
    await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}/dormant${query}`).expect(200),
  );
}

it("met un produit en barres et range ses clients du plus gros au plus petit", async () => {
  const big = await proCompany();
  const first = await proOrder(1, [{ sku: CROISSANT, quantity: 6 }], big);
  const second = await proOrder(1, [{ sku: CROISSANT, quantity: 4 }], big);
  const small = await proOrder(3, [
    { sku: CROISSANT, quantity: 1 },
    { sku: BREAD, quantity: 2 },
  ]);

  const bars = await trend(CROISSANT);
  const bigHt = (await lineHt(first.id, CROISSANT)) + (await lineHt(second.id, CROISSANT));
  const smallHt = await lineHt(small.id, CROISSANT);
  expect(bars).toMatchObject({ sku: CROISSANT, grain: "day" });
  expect(bars.bars.find((bar) => bar.from === dayAgo(1))).toMatchObject({
    orders: 2,
    pieces: 10,
    weightGrams: 0,
    revenueHtCents: bigHt,
  });
  expect(bars.bars.find((bar) => bar.from === dayAgo(3))).toMatchObject({
    orders: 1,
    pieces: 1,
    revenueHtCents: smallHt,
  });
  expect(bars.bars.find((bar) => bar.from === dayAgo(2))).toMatchObject({ orders: 0 });

  const view = await clients(CROISSANT);
  expect(view).toMatchObject({ sku: CROISSANT, period: "30", from: dayAgo(29), to: dayAgo(0) });
  expect(view.clients.map((client) => [client.companyId, client.orders, client.pieces])).toEqual([
    [big.companyId, 2, 10],
    [expect.any(String), 1, 1],
  ]);
  expect(view.clients[0]?.revenueHtCents).toBe(bigHt);
});

it("ne compte ni la commande annulée, ni l'offerte, ni celle réglée à la caisse de la boutique", async () => {
  const cancelled = await proOrder(1, [{ sku: CROISSANT, quantity: 1 }]);
  await ctx.prisma.order.update({ where: { id: cancelled.id }, data: { status: "cancelled" } });
  const offeredTo = await proCompany();
  await placeOrderForCustomer(ctx, {
    staffUserId: E2E_STAFF_ID,
    companyId: offeredTo.companyId,
    buyerUserId: offeredTo.buyerId,
    settlement: "offered",
    offer: { nature: "tasting", note: "Dégustation", notifyCustomer: false },
    placedAt: morningOf(1),
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    lines: [{ sku: CROISSANT, quantity: 5 }],
  });
  const particular = await createUser(ctx.prisma, { auth0Sub: "auth0|product-trend-particular" });
  await placedAtShopTill(ctx, particular.id);

  const bars = await trend(CROISSANT, "month");
  expect(bars.bars.every((bar) => bar.orders === 0 && bar.revenueHtCents === 0)).toBe(true);
  expect(bars.bars.length).toBeGreaterThan(0);
  expect((await clients(CROISSANT)).clients).toEqual([]);
});

it("refuse un SKU inconnu en 404, une forme inconnue en 400, et se ferme à qui n'a pas b2b_growth", async () => {
  const unknownBars = await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}/${UNKNOWN}/bars`).expect(404);
  expect(JSON.stringify(unknownBars.body)).toContain(UNKNOWN);
  await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}/${UNKNOWN}/clients`).expect(404);
  await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}/${CROISSANT}/bars?grain=year`).expect(400);
  await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}/${CROISSANT}/clients?period=7`).expect(400);
  await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}/dormant?days=0`).expect(400);
  await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}/dormant?sku=x`).expect(400);
  const outsider = await staffWith(ctx, "sans-croissance-produit", [
    { resource: "b2b_orders", action: "read" },
  ]);
  await ctx.asSub(outsider).get(`${PRODUCTS}/dormant`).expect(403);
  await ctx.asSub(outsider).get(`${PRODUCTS}/${CROISSANT}/bars`).expect(403);
});

it("rend le jamais commandé et l'endormi, pas l'éveillé ni le retiré", async () => {
  await proOrder(40, [{ sku: BREAD, quantity: 1 }]);
  await proOrder(2, [{ sku: CROISSANT, quantity: 1 }]);
  const cancelled = await proOrder(1, [{ sku: BREAD, quantity: 1 }]);
  await ctx.prisma.order.update({ where: { id: cancelled.id }, data: { status: "cancelled" } });
  await ctx.prisma.catalogItem.update({
    where: { sku: OTHER },
    data: { withdrawnAt: morningOf(5) },
  });

  const view = await dormant();

  expect(view).toMatchObject({ days: 30, since: dayAgo(30) });
  expect(view.asleep.find((row) => row.sku === BREAD)).toMatchObject({
    lastOrderedOn: dayAgo(40),
    familyName: "Pains",
  });
  const never = view.neverOrdered.map((row) => row.sku);
  expect(never.length).toBeGreaterThan(0);
  expect(never).not.toContain(BREAD);
  expect(never).not.toContain(CROISSANT);
  expect(never).not.toContain(OTHER);
  expect(view.asleep.map((row) => row.sku)).not.toContain(CROISSANT);

  const wider = await dormant("?days=60");
  expect(wider.asleep.map((row) => row.sku)).not.toContain(BREAD);
});
