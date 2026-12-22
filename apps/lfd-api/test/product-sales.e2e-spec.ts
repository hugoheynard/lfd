/**
 * E2E des **ventes par produit** (`documentation/commandes/plan-analytics-produit.md`, Q1).
 *
 * Ce que seul le vrai Postgres prouve : le périmètre est celui du chiffre
 * d'affaires (une commande annulée, offerte ou réglée à la caisse de la
 * boutique ne compte pas), une ligne au poids compte des grammes à part des
 * pièces, la famille vient du catalogue servi — et le mur `b2b_growth`.
 */
import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";
import type { ProductSalesView } from "@lfd/backoffice-contracts";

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
/** Le pain au chocolat du semis, passé au poids par 50 g. */
const WEIGHED = "VIE-002-1";
const BREAD = "PAI-001-1";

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
    auth0Sub: `auth0|products-${String(seq)}`,
    email: `products-${String(seq)}@example.test`,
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
  lines: readonly { sku: string; quantity: number; saleUnit?: "piece" | "weight" }[],
): Promise<PlacedTestOrder> {
  const pro = await proCompany();
  return placeOrder(ctx, {
    buyerUserId: pro.buyerId,
    companyId: pro.companyId,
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

async function goodsHt(orderId: string): Promise<number> {
  const order = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { subtotalCents: true, discountCents: true, voucherDiscountCents: true },
  });
  return Math.max(0, order.subtotalCents - order.discountCents - order.voucherDiscountCents);
}

async function report(): Promise<ProductSalesView> {
  return jsonBody<ProductSalesView>(
    await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}?period=30`).expect(200),
  );
}

it("classe les produits, sépare les grammes des pièces, et regroupe par famille", async () => {
  await ctx.prisma.catalogItem.update({
    where: { sku: WEIGHED },
    data: { saleUnit: "weight", weightStepGrams: 50, weightMinGrams: null },
  });
  const mixed = await proOrder(1, [
    { sku: CROISSANT, quantity: 4 },
    { sku: WEIGHED, quantity: 1_250, saleUnit: "weight" },
  ]);
  const croissants = await proOrder(2, [{ sku: CROISSANT, quantity: 2 }]);
  const before = await proOrder(35, [{ sku: BREAD, quantity: 1 }]);

  const view = await report();

  const croissantHt =
    (await lineHt(mixed.id, CROISSANT)) + (await lineHt(croissants.id, CROISSANT));
  const weighedHt = await lineHt(mixed.id, WEIGHED);
  const breadHt = await lineHt(before.id, BREAD);
  expect(view.products.find((row) => row.sku === CROISSANT)).toMatchObject({
    orders: 2,
    pieces: 6,
    weightGrams: 0,
    revenueHtCents: croissantHt,
    familyName: "Viennoiseries",
  });
  expect(view.products.find((row) => row.sku === WEIGHED)).toMatchObject({
    orders: 1,
    pieces: 0,
    weightGrams: 1_250,
    revenueHtCents: weighedHt,
  });
  expect(view.products.find((row) => row.sku === BREAD)).toMatchObject({
    orders: 0,
    revenueHtCents: 0,
    familyName: "Pains",
    previous: { orders: 1, pieces: 1, weightGrams: 0, revenueHtCents: breadHt },
  });
  expect(view.families.find((family) => family.name === "Viennoiseries")).toMatchObject({
    products: 2,
    revenueHtCents: croissantHt + weighedHt,
  });
  expect(view.current).toMatchObject({
    from: dayAgo(29),
    to: dayAgo(0),
    linesHtCents: croissantHt + weighedHt,
    goodsHtCents: (await goodsHt(mixed.id)) + (await goodsHt(croissants.id)),
  });
  expect(view.previous).toMatchObject({
    linesHtCents: breadHt,
    goodsHtCents: await goodsHt(before.id),
  });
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
  const particular = await createUser(ctx.prisma, { auth0Sub: "auth0|products-particular" });
  await placedAtShopTill(ctx, particular.id);

  const view = await report();

  expect(view.products).toEqual([]);
  expect(view.families).toEqual([]);
  expect(view.current).toMatchObject({ linesHtCents: 0, goodsHtCents: 0 });
});

it("refuse une période inconnue, et se ferme à qui n'a pas b2b_growth", async () => {
  await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}?period=7`).expect(400);
  await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}?period=30&month=2026-11`).expect(400);
  await ctx.asSub(E2E_STAFF_SUB).get(`${PRODUCTS}?sku=VIE-001-1`).expect(400);
  const outsider = await staffWith(ctx, "sans-croissance", [
    { resource: "b2b_orders", action: "read" },
  ]);
  await ctx.asSub(outsider).get(PRODUCTS).expect(403);
});
