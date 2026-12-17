/**
 * E2E de **l'adoption de la marketplace** (`documentation/commandes/adoption-marketplace.md`).
 *
 * Ce que seul le vrai Postgres prouve : l'auteur de chaque commande, le retrait
 * immédiat séparé, le jour demandé comparé au jour de passation à Paris — et le
 * mur `b2b_growth`.
 */
import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";
import type { OrderAdoptionTrendView, OrderAdoptionView } from "@lfd/backoffice-contracts";

import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { staffWith } from "./operations-at-commerce-scene.js";
import { cardGatewayDouble, pickupSite, placeOrder } from "./order-factory.js";
import { switchResupplyOn } from "./resupply-switch.js";

const ADOPTION = "/admin/growth/order-adoption";
const SKU = "VIE-001-1";
const NONE = { orders: 0, teamOrders: 0, clientOrders: 0, automaticOrders: 0 };

/** Aujourd'hui à Paris, à l'heure dite. */
function todayAt(time: string): Date {
  return localToInstant(instantToLocal(new Date()).day, time) ?? new Date();
}

const clock = new FixedClock(todayAt("12:00"));
let ctx: E2eContext;
let today = "";
let siteId = "";
let pro = { companyId: "", userId: "" };

const staff = () => ctx.asSub(E2E_STAFF_SUB);

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      { token: CardProviders, value: cardGatewayDouble("pi_adoption") },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await switchResupplyOn(ctx);
  clock.set(todayAt("12:00"));
  today = instantToLocal(clock.now()).day;
  siteId = await pickupSite(ctx.prisma);
  await ctx.prisma.site.update({
    where: { id: siteId },
    data: {
      opening: {
        publicOpening: { start: "07:00", end: "19:00" },
        proPickup: { start: "07:00", end: "19:00" },
      },
    },
  });
  await staff()
    .patch("/admin/order-cutoff-settings")
    .send({ sameDayProAllowed: true, sameDayProWithoutCredit: "payment_link" })
    .expect(204);
  await staff()
    .post(`/admin/resupply-receipts/${siteId}/${today}/lines`)
    .send({ sku: SKU, quantity: 10 })
    .expect(204);
  const user = await createUser(ctx.prisma, {
    auth0Sub: "auth0|adoption",
    email: "adoption@example.test",
  });
  const company = await createCompany(ctx.prisma, {});
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: ["monthly"], status: "active" },
  });
  await attachTo(ctx.prisma, user.id, company.id);
  pro = { companyId: company.id, userId: user.id };
});

/** Une commande saisie par l'équipe, comme l'écran l'envoie. */
async function byTeam(day: string, supply: object = {}): Promise<string> {
  const response = await staff()
    .post("/admin/orders")
    .set(INTENT_KEY, freshIntent())
    .send({
      companyId: pro.companyId,
      buyerUserId: pro.userId,
      settlement: "account",
      ...supply,
      requestedDeliveryDate: day,
      fulfillmentMethod: "pickup",
      pickupAddressId: siteId,
      requestedWindow: { start: "12:00", end: "13:00" },
      lines: [{ sku: SKU, quantity: 1 }],
    })
    .expect(201);
  return jsonBody<{ readonly id: string }>(response).id;
}

async function byClient(forDay: string): Promise<string> {
  const order = await placeOrder(ctx, {
    buyerUserId: pro.userId,
    companyId: pro.companyId,
    settlement: "account",
    forDay,
    placedAt: clock.now(),
    fulfillment: { method: "pickup", pickupSiteId: siteId },
    lines: [{ sku: SKU, quantity: 1 }],
  });
  return order.id;
}

async function adoption(): Promise<OrderAdoptionView> {
  return jsonBody<OrderAdoptionView>(await staff().get(`${ADOPTION}?period=30`).expect(200));
}

it("sépare le retrait immédiat des commandes à l'avance, et l'équipe du client", async () => {
  const tomorrow = addDays(today, 1);
  await byTeam(today, { supply: "shelf", entryShortcut: "immediate_pickup" });
  await byTeam(tomorrow);
  await byClient(tomorrow);
  await byClient(tomorrow);
  const cancelled = await byTeam(tomorrow);
  await ctx.prisma.order.update({ where: { id: cancelled }, data: { status: "cancelled" } });
  clock.set(localToInstant(addDays(today, -35), "10:00") ?? new Date());
  await byClient(addDays(today, -34));
  clock.set(todayAt("12:00"));

  const view = await adoption();

  expect(view.byHorizon).toEqual([
    {
      key: "in_advance",
      current: { orders: 3, teamOrders: 1, clientOrders: 2, automaticOrders: 0 },
      previous: { orders: 1, teamOrders: 0, clientOrders: 1, automaticOrders: 0 },
    },
    { key: "same_day", current: NONE, previous: NONE },
    {
      key: "immediate_pickup",
      current: { orders: 1, teamOrders: 1, clientOrders: 0, automaticOrders: 0 },
      previous: NONE,
    },
  ]);
});

it("range au jour même une prise en vitrine sans le raccourci du comptoir", async () => {
  await byTeam(today, { supply: "shelf" });

  expect(
    (await adoption()).byHorizon.map((share) => [share.key, share.current.teamOrders]),
  ).toEqual([
    ["in_advance", 0],
    ["same_day", 1],
    ["immediate_pickup", 0],
  ]);
});

it("suit l'évolution jour par jour, et nomme les comptes que l'équipe sert", async () => {
  const tomorrow = addDays(today, 1);
  await byTeam(tomorrow);
  await byClient(tomorrow);
  await byTeam(today, { supply: "shelf", entryShortcut: "immediate_pickup" });
  clock.set(localToInstant(addDays(today, -1), "10:00") ?? new Date());
  await byClient(today);
  clock.set(todayAt("12:00"));

  const view = jsonBody<OrderAdoptionTrendView>(
    await staff().get(`${ADOPTION}/trend?grain=day`).expect(200),
  );

  expect(view.points).toHaveLength(31);
  expect(view.points.slice(-2)).toEqual([
    {
      from: addDays(today, -1),
      to: addDays(today, -1),
      inAdvance: { orders: 1, teamOrders: 0, clientOrders: 1, automaticOrders: 0 },
      immediatePickup: NONE,
    },
    {
      from: today,
      to: today,
      inAdvance: { orders: 2, teamOrders: 1, clientOrders: 1, automaticOrders: 0 },
      immediatePickup: { orders: 1, teamOrders: 1, clientOrders: 0, automaticOrders: 0 },
    },
  ]);
  const account = { clientKey: `company:${pro.companyId}`, companyId: pro.companyId };
  expect(view.accounts.inAdvance).toEqual([
    expect.objectContaining({ ...account, orders: 3, teamOrders: 1 }),
  ]);
  expect(view.accounts.immediatePickup).toEqual([
    expect.objectContaining({ ...account, orders: 1, teamOrders: 1 }),
  ]);
});

it("refuse une période inconnue, et se ferme à qui n'a pas b2b_growth", async () => {
  await staff().get(`${ADOPTION}?period=7`).expect(400);
  await staff().get(`${ADOPTION}/trend?grain=year`).expect(400);
  const outsider = await staffWith(ctx, "sans-croissance", [
    { resource: "b2b_orders", action: "read" },
  ]);
  await ctx.asSub(outsider).get(ADOPTION).expect(403);
});
