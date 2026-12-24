/**
 * E2E du **panier moyen** (`documentation/commandes/le-panier-moyen.md`).
 *
 * Ce que seul le vrai Postgres prouve : le panier est celui de la page Chiffre
 * d'affaires, une remise de commande se répartit sur ses articles sans qu'un
 * centime se perde, le panier du milieu et les tailles sont ceux des commandes,
 * la clientèle filtre — et le mur `b2b_growth`.
 */
import { randomUUID } from "node:crypto";

import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";
import type {
  BasketReportView,
  BasketTrendView,
  RevenueReportView,
} from "@lfd/backoffice-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { Clock } from "../src/platform/time/clock.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { staffWith, stubAdminVerifier } from "./operations-at-commerce-scene.js";
import { pickupSite, placeOrder, type PlacedTestOrder } from "./order-factory.js";

const BASKET = "/admin/growth/revenue/basket";
const CROISSANT = "VIE-001-1";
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
    auth0Sub: `auth0|basket-${String(seq)}`,
    email: `basket-${String(seq)}@example.test`,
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

async function goodsHt(orderId: string): Promise<number> {
  const order = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { subtotalCents: true, discountCents: true, voucherDiscountCents: true },
  });
  return Math.max(0, order.subtotalCents - order.discountCents - order.voucherDiscountCents);
}

/** Une remise de commande, posée en base : c'est sa répartition qu'on éprouve, pas sa passation. */
async function discount(orderId: string, amountCents: number): Promise<void> {
  await ctx.prisma.$transaction(async (tx) => {
    const { subtotalCents, totalCents } = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
    });
    await tx.order.update({
      where: { id: orderId },
      data: { discountCents: amountCents, totalCents: totalCents - amountCents },
    });
    await tx.orderDiscount.create({
      data: {
        id: randomUUID(),
        orderId,
        origin: "frozen",
        rank: 1,
        baseCents: subtotalCents,
        amountCents,
        vatShares: [{ rate: 5.5, htCents: amountCents }],
      },
    });
  });
}

async function report(query = ""): Promise<BasketReportView> {
  return jsonBody<BasketReportView>(
    await ctx.asSub(E2E_STAFF_SUB).get(`${BASKET}?period=30${query}`).expect(200),
  );
}

async function trend(query = ""): Promise<BasketTrendView> {
  return jsonBody<BasketTrendView>(
    await ctx.asSub(E2E_STAFF_SUB).get(`${BASKET}/trend?grain=week${query}`).expect(200),
  );
}

const sum = (values: readonly number[]): number => values.reduce((acc, value) => acc + value, 0);

it("🔴 les familles redonnent le panier moyen de la page CA, remise de commande comprise", async () => {
  const mixed = await proOrder(1, [
    { sku: CROISSANT, quantity: 7 },
    { sku: BREAD, quantity: 3 },
  ]);
  const small = await proOrder(2, [{ sku: CROISSANT, quantity: 1 }]);
  const big = await proOrder(1, [{ sku: BREAD, quantity: 90 }]);
  await discount(mixed.id, 101);
  const goods = await Promise.all([small, mixed, big].map((order) => goodsHt(order.id)));

  const view = await report();
  const revenue = jsonBody<RevenueReportView>(
    await ctx.asSub(E2E_STAFF_SUB).get("/admin/growth/revenue?period=30").expect(200),
  );

  expect(view.current).toMatchObject({
    from: dayAgo(29),
    to: dayAgo(0),
    orders: 3,
    averageHtCents: Math.round(sum(goods) / 3),
    medianHtCents: [...goods].sort((left, right) => left - right)[1],
  });
  expect(view.current.averageHtCents).toBe(revenue.current.averageBasketHtCents);
  expect(sum(view.current.flows.map((flow) => flow.averageHtCents))).toBe(
    view.current.averageHtCents,
  );
  expect(view.families.map((family) => family.name).sort()).toEqual(["Pains", "Viennoiseries"]);
  expect(view.products.map((row) => row.sku).sort()).toEqual([BREAD, CROISSANT]);
  expect(view.previous).toMatchObject({ orders: 0, averageHtCents: null, flows: [] });
});

it("l'évolution compte chaque commande une fois, dans sa semaine et sa taille", async () => {
  await proOrder(0, [{ sku: CROISSANT, quantity: 1 }]);
  const before = await proOrder(14, [{ sku: BREAD, quantity: 90 }]);

  const { points, families } = await trend();

  expect(points).toHaveLength(8);
  expect(sum(points.map((point) => point.orders))).toBe(2);
  expect(points.at(-1)).toMatchObject({
    to: dayAgo(0),
    orders: 1,
    tiers: { under_20: 1, from_20: 0, from_50: 0, from_100: 0 },
  });
  // Quatorze jours pile : deux semaines plus tôt, quel que soit le jour.
  expect(points.at(-3)).toMatchObject({ orders: 1, averageHtCents: await goodsHt(before.id) });
  expect(points.at(-2)).toMatchObject({ orders: 0, averageHtCents: null });
  for (const point of points) {
    expect(sum(point.families.map((family) => family.averageHtCents))).toBe(
      point.averageHtCents ?? 0,
    );
    expect(point.families).toHaveLength(families.length);
    expect(sum(Object.values(point.tiers))).toBe(point.orders);
  }
});

it("la clientèle isole les siens, et une commande annulée ne compte pas", async () => {
  await proOrder(1, [{ sku: CROISSANT, quantity: 2 }]);
  const cancelled = await proOrder(1, [{ sku: CROISSANT, quantity: 50 }]);
  await ctx.prisma.order.update({ where: { id: cancelled.id }, data: { status: "cancelled" } });

  expect((await report("&clientele=pro")).current.orders).toBe(1);
  expect((await report("&clientele=public")).current.orders).toBe(0);
  expect(sum((await trend("&clientele=public")).points.map((point) => point.orders))).toBe(0);
});

it("refuse un filtre inconnu, et se ferme à qui n'a pas b2b_growth", async () => {
  await ctx.asSub(E2E_STAFF_SUB).get(`${BASKET}?period=7`).expect(400);
  await ctx.asSub(E2E_STAFF_SUB).get(`${BASKET}?period=30&month=2026-11`).expect(400);
  await ctx.asSub(E2E_STAFF_SUB).get(`${BASKET}?clientele=unknown`).expect(400);
  await ctx.asSub(E2E_STAFF_SUB).get(`${BASKET}/trend?grain=day`).expect(400);
  const outsider = await staffWith(ctx, "sans-croissance", [
    { resource: "b2b_orders", action: "read" },
  ]);
  await ctx.asSub(outsider).get(BASKET).expect(403);
});
