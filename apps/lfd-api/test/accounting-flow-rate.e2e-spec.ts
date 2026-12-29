/**
 * E2E du **taux de commandes sans rattrapage**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * Ce que seul le vrai Postgres prouve :
 * - quatre commandes servies hier — une rattrapée, une jamais remise, une à
 *   l'arrêt ouvert pourtant retirée au comptoir, une passée par le flux —
 *   rendent 25 %, et les comptes 4 / 1 / 2 : le compte se fait en SQL sur
 *   `orders` et `accounting_adjustment`, les arrêts ouverts viennent de la
 *   livraison, et rien n'est compté deux fois ;
 * - une commande annulée, et une commande d'aujourd'hui, restent hors du
 *   dénominateur ;
 * - une commande que le client n'est pas venu retirer (`no_show`, déclarée au
 *   comptoir) est passée par le flux, jamais en souffrance ;
 * - une période qui finit avant le jour de mesure se rend « non mesurée » ;
 * - le droit `b2b_accounting_adjustments:read` est exigé.
 *
 * 🔴 Le jour de mesure est une ligne posée par migration, et `ctx.reset()` la
 * tronque avec le reste : chaque test la repose, à une date RELATIVE (il y a
 * trente jours), par la même forme que la migration — une ligne `measure`.
 *
 * Doublées : la signature du jeton (le jeton EST le `sub`), et l'horloge,
 * épinglée hier matin pour composer et faire partir la tournée.
 */
import {
  addDays,
  instantToLocal,
  localToInstant,
  type CreatedPickupResponse,
} from "@lfd/contracts";
import {
  type AdminOrderEstimateView,
  type CounterParticularPlacedOrderResponse,
  type FlowRateView,
} from "@lfd/backoffice-contracts";

import { weekStartOf } from "../src/lafoliecoffee/accounting/adjustments/domain/services/flow-rate-period.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import type { Instant } from "../src/platform/context/request-context.js";
import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { Clock } from "../src/platform/time/clock.js";
import { SystemClock } from "../src/platform/time/system-clock.js";
import { billOutside } from "./billed-outside-order.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { declareBins, depart, loadBin } from "./delivery-loading-scene.js";
import {
  addVehicle,
  ADMIN_VERIFIER_OVERRIDE,
  assign,
  forgetCustomer,
  openRound,
  ROUNDS,
  seedDelivery,
} from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_SUB,
  jsonBody,
  placedDaysAgo,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { pickupSite, placeOrder, type PlacedTestOrder } from "./order-factory.js";

const BASE = "/admin/accounting/adjustments";
/** Le jour de mesure, relatif : il y a trente jours. */
const MEASURED_DAYS_AGO = 30;

/** L'horloge du serveur, épinglée le temps de faire partir la tournée d'hier. */
class PinnableClock extends SystemClock {
  pinned: Instant | null = null;

  override now(): Instant {
    return this.pinned ?? super.now();
  }
}

const clock = new PinnableClock();
let ctx: E2eContext;
let sequence = 0;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: Clock, value: clock }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  forgetCustomer();
  clock.pinned = null;
  await ctx.prisma.accountingAdjustmentMeasure.create({
    data: { id: "measure", measuredFrom: new Date(daysAgo(MEASURED_DAYS_AGO)) },
  });
});

const admin = () => ctx.asSub(E2E_STAFF_SUB);

function today(): string {
  return instantToLocal(new Date()).day;
}

function yesterday(): string {
  return addDays(today(), -1);
}

/** Hier à 7 h, heure de Paris : le départ de la tournée. */
function yesterdayMorning(): Date {
  const instant = localToInstant(yesterday(), "07:00");
  if (instant === null) {
    throw new RangeError(`Instant introuvable : ${yesterday()} 07:00`);
  }
  return instant;
}

/** Une commande au compte à retirer, passée il y a trois jours pour `forDay` (hier par défaut). */
async function pickupOrder(forDay = yesterday()): Promise<PlacedTestOrder> {
  sequence += 1;
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const buyer = await createUser(ctx.prisma, { auth0Sub: `auth0|taux-${String(sequence)}` });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  return placeOrder(ctx, {
    buyerUserId: buyer.id,
    companyId: company.id,
    settlement: "account",
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    placedAt: new Date(placedDaysAgo(3)),
    forDay,
  });
}

/** Le retrait au comptoir, saisi par numéro. */
async function handOverAtCounter(orderNumber: string): Promise<void> {
  await admin().post(`/admin/handover/manual/${orderNumber}`).expect(201);
  await ctx.drain();
}

/**
 * Une livraison d'hier, composée, chargée et partie hier matin, rentrée
 * aujourd'hui par le staff : son arrêt reste ouvert.
 */
async function deliveryWithOpenStop(): Promise<{ readonly orderNumber: string }> {
  const order = await seedDelivery(ctx, yesterday());
  clock.pinned = yesterdayMorning();
  const roundId = await openRound(ctx, yesterday(), await addVehicle(ctx, "Kangoo"));
  await assign(ctx, yesterday(), roundId, order.id);
  const [binId] = await declareBins(ctx, order.id, 1);
  await loadBin(ctx, roundId, { binId: binId ?? "" }).expect(204);
  expect((await depart(ctx, roundId)).status).toBe(204);
  clock.pinned = null;
  await admin().post(`${ROUNDS}/${roundId}/return`).expect(204);
  await ctx.drain();
  return { orderNumber: order.reference };
}

const COUNTER = "/admin/counter/particular-orders";

/**
 * Une commande d'un particulier à régler en boutique, saisie au comptoir il
 * y a trois jours pour hier, puis déclarée « le client n'est pas venu »
 * aujourd'hui, après la fin de son créneau — par les routes du comptoir,
 * comme dans `counter-particular-no-show.e2e-spec.ts`.
 */
async function shopTillNoShow(settlement?: Readonly<Record<string, unknown>>): Promise<string> {
  const orderId = await particularOrder(settlement);
  await admin()
    .post(`${COUNTER}/${orderId}/no-show`)
    .set(INTENT_KEY, freshIntent())
    .send({})
    .expect(204);
  await ctx.drain();
  return orderId;
}

/** Notée au comptoir il y a trois jours pour hier, et pas encore remise. */
async function particularOrder(settlement?: Readonly<Record<string, unknown>>): Promise<string> {
  const particular = await createUser(ctx.prisma, { auth0Sub: "auth0|taux-particulier" });
  const site = jsonBody<CreatedPickupResponse>(
    await admin()
      .post("/admin/pickup-addresses")
      .set(INTENT_KEY, freshIntent())
      .send({
        label: "La Boutique",
        ligne1: "5 rue du Four",
        ligne2: "",
        codePostal: "75002",
        ville: "Paris",
        pays: "France",
        discounts: { b2b: null, b2c: null },
      })
      .expect(201),
  ).id;
  await ctx.prisma.$executeRawUnsafe("SELECT public.bascule_des_promotions()");
  ctx.app.get(PricingMaterialsCache).invalidate();
  const basket = {
    buyerUserId: particular.id,
    fulfillmentMethod: "pickup",
    pickupAddressId: site,
    requestedDeliveryDate: yesterday(),
    requestedWindow: { start: "07:00", end: "08:00" },
    note: "",
    lines: [{ sku: "VIE-001-1", quantity: 6 }],
    ...(settlement === undefined ? {} : { settlement }),
  };
  clock.pinned = new Date(placedDaysAgo(3));
  const seen = jsonBody<AdminOrderEstimateView>(
    await admin().post(`${COUNTER}/estimate`).send(basket).expect(200),
  );
  const placed = jsonBody<CounterParticularPlacedOrderResponse>(
    await admin()
      .post(COUNTER)
      .set(INTENT_KEY, freshIntent())
      .send({ ...basket, expectedTotalCents: seen.amounts?.totalCents })
      .expect(201),
  );
  clock.pinned = null;
  return placed.id;
}

async function flowRate(from: string, to: string, agent = admin()): Promise<FlowRateView> {
  return jsonBody<FlowRateView>(
    await agent.get(`${BASE}/flow-rate`).query({ from, to }).expect(200),
  );
}

describe("le taux de commandes sans rattrapage", () => {
  it("🔴 quatre commandes servies hier — rattrapée, non remise, arrêt ouvert, passée : 25 %, 4 / 1 / 2", async () => {
    const adjusted = await pickupOrder();
    await admin()
      .post(`${BASE}/orders/${adjusted.id}/handover`)
      .set(INTENT_KEY, freshIntent())
      .send({ reasonCode: "scan_missed", reason: "" })
      .expect(201);
    await pickupOrder();
    const openStop = await deliveryWithOpenStop();
    await handOverAtCounter(openStop.orderNumber);
    const passed = await pickupOrder();
    await handOverAtCounter(passed.orderNumber);
    await ctx.drain();

    const view = await flowRate(addDays(today(), -7), addDays(today(), 1));

    expect(view).toMatchObject({
      measured: true,
      measuredFrom: instantToLocal(new Date(daysAgo(MEASURED_DAYS_AGO))).day,
      counted: { from: addDays(today(), -7), to: today() },
      served: 4,
      adjusted: 1,
      suffering: 2,
      passed: 1,
      rate: 25,
    });
    expect(view.detail.byGesture).toEqual([
      { gesture: "handover_recorded", gestures: 1, orders: 1 },
    ]);
    expect(view.detail.byReason).toEqual([{ reasonCode: "scan_missed", gestures: 1, orders: 1 }]);
    expect(view.detail.byFulfillment).toEqual([
      { fulfillment: "pickup", served: 3, adjusted: 1, suffering: 1, passed: 1, rate: 33 },
      { fulfillment: "delivery", served: 1, adjusted: 0, suffering: 1, passed: 0, rate: 0 },
    ]);
    expect(view.detail.bySettlement[0]).toEqual({
      settlement: "account",
      served: 4,
      adjusted: 1,
      suffering: 2,
      passed: 1,
      rate: 25,
    });
    expect(view.curve).toHaveLength(12);
    expect(view.curve.find((week) => week.weekStart === weekStartOf(yesterday()))).toMatchObject({
      measured: true,
      served: 4,
      rate: 25,
    });
  });

  it("une commande annulée et une commande d'aujourd'hui restent hors du dénominateur", async () => {
    const cancelled = await pickupOrder();
    // Aucune route n'annule une commande dont le jour est passé : l'état se
    // pose en base, comme dans `accounting-stop-adjustments.e2e-spec.ts`.
    await ctx.prisma.order.update({ where: { id: cancelled.id }, data: { status: "cancelled" } });
    await pickupOrder(today());
    const passed = await pickupOrder();
    await handOverAtCounter(passed.orderNumber);

    const view = await flowRate(addDays(today(), -7), addDays(today(), 1));

    expect(view).toMatchObject({ served: 1, adjusted: 0, suffering: 0, passed: 1, rate: 100 });
  });

  it("🔴 une commande « le client n'est pas venu » est passée par le flux, jamais en souffrance", async () => {
    const orderId = await shopTillNoShow();
    expect(
      await ctx.prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { status: true, handedOverAt: true, settlementVenue: true },
      }),
    ).toEqual({ status: "no_show", handedOverAt: null, settlementVenue: "shop_till" });

    const view = await flowRate(addDays(today(), -7), addDays(today(), 1));

    expect(view).toMatchObject({ served: 1, adjusted: 0, suffering: 0, passed: 1, rate: 100 });
    expect(view.detail.bySettlement[2]).toEqual({
      settlement: "shop_till",
      served: 1,
      adjusted: 0,
      suffering: 0,
      passed: 1,
      rate: 100,
    });
  });

  /**
   * Régression : le SQL rangeait « au compte » tout lieu autre que `shop_till`
   * (leur statut est `not_required`).
   */
  it.each([
    ["prépayée en boutique — la même caisse", { venue: "shop_till_prepaid" }, "shop_till"],
    [
      "réglée par une application tierce",
      { venue: "third_party_app", appName: "Uber Eats" },
      "third_party_app",
    ],
  ])(
    "🔴 une commande %s se range sous son règlement, jamais au compte",
    async (_, settlement, expected) => {
      await shopTillNoShow(settlement);

      const view = await flowRate(addDays(today(), -7), addDays(today(), 1));

      expect(view.detail.bySettlement.find((row) => row.settlement === expected)).toMatchObject({
        served: 1,
      });
      expect(view.detail.bySettlement.find((row) => row.settlement === "account")).toMatchObject({
        served: 0,
      });
    },
  );

  it("🔴 une commande facturée hors de l'application ne fait pas échouer le taux : son règlement", async () => {
    await billOutside(
      ctx,
      await particularOrder({ venue: "third_party_app", appName: "Ailleurs" }),
    );

    const view = await flowRate(addDays(today(), -7), addDays(today(), 1));

    // Servie hier et pas remise : en souffrance, sous son règlement et nul autre.
    expect(view).toMatchObject({ served: 1, suffering: 1 });
    expect(view.detail.bySettlement.filter((row) => row.served > 0)).toEqual([
      expect.objectContaining({ settlement: "billed_outside", served: 1 }),
    ]);
  });

  it("🔴 une période qui finit avant le jour de mesure est « non mesurée », sans taux", async () => {
    const view = await flowRate(
      addDays(today(), -MEASURED_DAYS_AGO - 20),
      addDays(today(), -MEASURED_DAYS_AGO - 5),
    );

    expect(view).toMatchObject({ measured: false, counted: null, served: 0, rate: null });
    expect(view.detail.byGesture).toEqual([]);
  });

  it("refuse une période à l'envers ou trop longue (400)", async () => {
    await admin()
      .get(`${BASE}/flow-rate`)
      .query({ from: today(), to: addDays(today(), -1) })
      .expect(400);
    await admin()
      .get(`${BASE}/flow-rate`)
      .query({ from: addDays(today(), -401), to: today() })
      .expect(400);
  });

  it("exige le droit de lecture des rattrapages (403)", async () => {
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "compta-seule",
        label: "Comptabilité seule",
        grants: [{ resource: "b2b_accounting", action: "write" }],
      })
      .expect(201);
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "rattrapages-lecture",
        label: "Rattrapages (lecture)",
        grants: [{ resource: "b2b_accounting_adjustments", action: "read" }],
      })
      .expect(201);
    const accountant = await staffWithRole(ctx, "compta-sans-taux", "compta-seule");
    const supervisor = await staffWithRole(ctx, "superviseur-taux", "rattrapages-lecture");

    await accountant.agent
      .get(`${BASE}/flow-rate`)
      .query({ from: addDays(today(), -7), to: today() })
      .expect(403);
    expect((await flowRate(addDays(today(), -7), today(), supervisor.agent)).measured).toBe(true);
  });
});
