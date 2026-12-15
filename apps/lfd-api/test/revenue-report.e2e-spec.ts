/**
 * E2E du **chiffre d'affaires** (`documentation/commandes/le-chiffre-d-affaires.md`).
 *
 * Ce que seul le vrai Postgres prouve : les sommes SQL égales à ce que les
 * commandes portent, le jour lu à l'heure de Paris, une commande annulée hors
 * du CA, le classement des clients — et le mur `b2b_growth`.
 */
import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";
import type { RevenueBarsView, RevenueReportView } from "@lfd/backoffice-contracts";

import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { Clock } from "../src/platform/time/clock.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { staffWith, stubAdminVerifier } from "./operations-at-commerce-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import {
  cardGatewayDouble,
  payByCard,
  pickupSite,
  placeOrder,
  type PlacedTestOrder,
} from "./order-factory.js";

const REVENUE = "/admin/growth/revenue";
const STAFF = "staff-e2e";
const SKU = "PAI-001-1";

let ctx: E2eContext;
let seq = 0;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: CardProviders, value: cardGatewayDouble("pi_revenue") },
    ],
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

interface Pro {
  readonly companyId: string;
  readonly buyerId: string;
  readonly buyerSub: string;
}

async function proCompany(enseigne: string, nafCode = ""): Promise<Pro> {
  seq += 1;
  const buyerSub = `auth0|revenue-${String(seq)}`;
  const buyer = await createUser(ctx.prisma, {
    auth0Sub: buyerSub,
    email: `revenue-${String(seq)}@example.test`,
  });
  const company = await createCompany(ctx.prisma, { enseigne, nafCode });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: ["monthly"], status: "active" },
  });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  return { companyId: company.id, buyerId: buyer.id, buyerSub };
}

function at(day: string, time: string): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new Error(`${time} existe tous les jours à Paris`);
  }
  return instant;
}

async function orderOf(
  enseigne: string,
  day: string,
  time: string,
  quantity: number,
  nafCode = "",
): Promise<PlacedTestOrder> {
  const pro = await proCompany(enseigne, nafCode);
  return placeOrder(ctx, {
    buyerUserId: pro.buyerId,
    companyId: pro.companyId,
    settlement: "account",
    placedAt: at(day, time),
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    lines: [{ sku: SKU, quantity }],
  });
}

const ADDRESS = {
  label: "",
  ligne1: "12 rue du Test",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

/** Hier matin, livrée à Val d'Isère. Un pro ne l'est qu'à une heure inscrite sur son adresse. */
async function deliveredOrder(enseigne: string): Promise<{ ht: number; ttc: number }> {
  const pro = await proCompany(enseigne);
  const created = await ctx
    .asSub(pro.buyerSub)
    .post(`/companies/${pro.companyId}/delivery-addresses`)
    .set(INTENT_KEY, freshIntent())
    .send({
      ...ADDRESS,
      label: "Hôtel",
      isDefault: true,
      specs: {
        signatureRequired: null,
        note: "",
        slotList: { mode: "everyday", slots: [] },
        deliveryContact: null,
        gps: null,
        windowMode: "deadline",
        deadlines: { mode: "everyday", times: ["10:00"] },
      },
    })
    .expect(201);
  const order = await placeOrder(ctx, {
    buyerUserId: pro.buyerId,
    companyId: pro.companyId,
    settlement: "account",
    placedAt: at(dayAgo(1), "08:30"),
    fulfillment: {
      method: "delivery",
      address: ADDRESS,
      addressId: jsonBody<{ id: string }>(created).id,
    },
    window: { start: null, end: "10:00" },
    lines: [{ sku: SKU, quantity: 2 }],
  });
  return amountsOf(order);
}

async function amountsOf(order: PlacedTestOrder): Promise<{ ht: number; ttc: number }> {
  const row = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    select: { totalCents: true, vatCents: true },
  });
  return { ht: row.totalCents - row.vatCents, ttc: row.totalCents };
}

async function report(): Promise<RevenueReportView> {
  return jsonBody<RevenueReportView>(
    await ctx.asSub(STAFF).get(`${REVENUE}?period=30`).expect(200),
  );
}

it("additionne les commandes de chaque période, au jour de Paris, et classe les clients", async () => {
  // 0 h 30 à Paris est encore la veille en UTC : le jour doit rester celui de Paris.
  const small = await amountsOf(await orderOf("Petit Chalet", dayAgo(2), "00:30", 1));
  const big = await amountsOf(await orderOf("Hôtel des Cimes", dayAgo(1), "08:30", 5));
  const before = await amountsOf(await orderOf("Ancien Client", dayAgo(35), "08:30", 2));

  const view = await report();

  expect(view.current).toMatchObject({
    from: dayAgo(29),
    to: dayAgo(0),
    orders: 2,
    revenueHtCents: small.ht + big.ht,
    revenueTtcCents: small.ttc + big.ttc,
  });
  expect(view.previous).toMatchObject({ orders: 1, revenueHtCents: before.ht });
  expect(view.current.days.filter((day) => day.revenueHtCents > 0)).toEqual([
    { day: dayAgo(2), revenueHtCents: small.ht, cumulativeHtCents: small.ht },
    { day: dayAgo(1), revenueHtCents: big.ht, cumulativeHtCents: small.ht + big.ht },
  ]);
  expect(view.byFulfillment).toEqual([
    {
      key: "pickup",
      orders: 2,
      revenueHtCents: small.ht + big.ht,
      previousRevenueHtCents: before.ht,
    },
    { key: "delivery", orders: 0, revenueHtCents: 0, previousRevenueHtCents: 0 },
  ]);
  expect(view.topClients.map((client) => [client.name, client.revenueHtCents])).toEqual([
    ["Hôtel des Cimes", big.ht],
    ["Petit Chalet", small.ht],
  ]);
});

it("lit un mois passé entier, comparé au mois d'avant entier", async () => {
  // 45 jours en arrière tombe toujours dans un mois clos.
  const placedOn = dayAgo(45);
  const month = placedOn.slice(0, 7);
  const old = await amountsOf(await orderOf("Ancien Client", placedOn, "08:30", 2));

  const view = jsonBody<RevenueReportView>(
    await ctx.asSub(STAFF).get(`${REVENUE}?period=month&month=${month}`).expect(200),
  );

  expect(view.current).toMatchObject({ from: `${month}-01`, orders: 1, revenueHtCents: old.ht });
  expect(view.current.to.slice(0, 7)).toBe(month);
  expect(view.current.days.length).toBeGreaterThanOrEqual(28);
  expect(view.previous.to < `${month}-01`).toBe(true);
});

it("sépare les frais facturés des livraisons offertes, et compte les clients exemptés", async () => {
  await ctx
    .asSub(STAFF)
    .post("/admin/delivery-zones")
    .set(INTENT_KEY, freshIntent())
    .send({
      label: "Val d'Isère",
      postalPrefixes: ["73150"],
      fee: { mode: "amount", cents: 2_000 },
    })
    .expect(201);
  const charged = await deliveredOrder("Payeur");
  await ctx
    .asSub(STAFF)
    .patch("/admin/delivery-pricing")
    .send({ b2b: { freeDeliveryThresholdCents: 1 } })
    .expect(204);
  const offered = await deliveredOrder("Exempté");

  const { deliveryFees } = await report();

  expect(deliveryFees.current).toEqual({
    orders: 2,
    revenueHtCents: charged.ht + offered.ht,
    feesHtCents: 2_000,
    offeredOrders: 1,
    offeredClients: 1,
    offeredCompanies: 1,
    waivedHtCents: 2_000,
    waivedByThresholdHtCents: 2_000,
    waivedByPromotionHtCents: 0,
  });
  expect(deliveryFees.previous.orders).toBe(0);
});

it("ne compte pas une commande annulée", async () => {
  const order = await orderOf("Client Parti", dayAgo(1), "08:30", 1);
  await ctx.prisma.order.update({ where: { id: order.id }, data: { status: "cancelled" } });

  const view = await report();

  expect(view.current.orders).toBe(0);
  expect(view.topClients).toEqual([]);
});

it("rend le même CA en barres, par jour, semaine et mois, réparti par clientèle", async () => {
  const order = await amountsOf(await orderOf("Hôtel des Cimes", dayAgo(1), "08:30", 3));

  for (const [grain, count] of [
    ["day", 31],
    ["week", 8],
    ["month", 12],
  ] as const) {
    const view = jsonBody<RevenueBarsView>(
      await ctx.asSub(STAFF).get(`${REVENUE}/bars?grain=${grain}`).expect(200),
    );
    expect(view.bars).toHaveLength(count);
    expect(view.bars.at(-1)?.to).toBe(dayAgo(0));
    expect(view.bars.filter((bar) => bar.revenueHtCents > 0)).toEqual([
      expect.objectContaining({
        revenueHtCents: order.ht,
        byClienteleHtCents: { pro: order.ht, public: 0, unknown: 0 },
      }),
    ]);
  }
});

it("répartit le CA pro par famille d'activité, d'après le NAF de la société, sans les particuliers", async () => {
  const restaurant = await amountsOf(await orderOf("Bistrot", dayAgo(1), "08:30", 2, "56.10A"));
  const formerRestaurant = await amountsOf(
    await orderOf("Brasserie", dayAgo(35), "08:30", 1, "5621Z"),
  );
  const office = await amountsOf(await orderOf("Bureau", dayAgo(1), "09:00", 1, "62.01Z"));
  const unnamed = await amountsOf(await orderOf("Sans Code", dayAgo(2), "08:30", 3));
  const person = await createUser(ctx.prisma, {
    auth0Sub: "auth0|revenue-person",
    email: "revenue-person@example.test",
  });
  const personal = await placeOrder(ctx, {
    buyerUserId: person.id,
    settlement: "card",
    placedAt: at(dayAgo(1), "10:00"),
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    lines: [{ sku: SKU, quantity: 1 }],
  });
  await payByCard(ctx, personal);

  const view = await report();

  expect(view.byClientele.find((share) => share.key === "public")?.orders).toBe(1);
  expect(view.byActivity).toEqual([
    {
      key: "hospitality",
      label: "Hôtellerie",
      orders: 0,
      revenueHtCents: 0,
      previousRevenueHtCents: 0,
    },
    {
      key: "restaurant",
      label: "Restauration",
      orders: 1,
      revenueHtCents: restaurant.ht,
      previousRevenueHtCents: formerRestaurant.ht,
    },
    {
      key: "cafe_bar",
      label: "Café, bar",
      orders: 0,
      revenueHtCents: 0,
      previousRevenueHtCents: 0,
    },
    {
      key: "food_retail",
      label: "Commerce alimentaire",
      orders: 0,
      revenueHtCents: 0,
      previousRevenueHtCents: 0,
    },
    {
      key: "other",
      label: "Autre activité",
      orders: 1,
      revenueHtCents: office.ht,
      previousRevenueHtCents: 0,
    },
    {
      key: "unknown",
      label: "Activité non renseignée",
      orders: 1,
      revenueHtCents: unnamed.ht,
      previousRevenueHtCents: 0,
    },
  ]);
});

it("refuse une période inconnue, et se ferme à qui n'a pas b2b_growth", async () => {
  await ctx.asSub(STAFF).get(`${REVENUE}?period=7`).expect(400);
  await ctx.asSub(STAFF).get(`${REVENUE}?period=30&month=2026-11`).expect(400);
  await ctx.asSub(STAFF).get(`${REVENUE}?month=2026-13`).expect(400);
  const outsider = await staffWith(ctx, "sans-croissance", [
    { resource: "b2b_orders", action: "read" },
  ]);
  await ctx.asSub(outsider).get(REVENUE).expect(403);
  await ctx.asSub(outsider).get(`${REVENUE}/bars`).expect(403);
  await ctx.asSub(STAFF).get(`${REVENUE}/bars?grain=year`).expect(400);
});
