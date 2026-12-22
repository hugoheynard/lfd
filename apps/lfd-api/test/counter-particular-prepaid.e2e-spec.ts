/**
 * E2E de la **commande d'un particulier notée au comptoir, déjà réglée hors de
 * chez nous** — prépayée à la caisse de la boutique, ou par une application
 * tierce (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`,
 * § 8.1, § 8.2, § 8.7, § 8.8).
 *
 * Ce qui ne se prouve qu'ici : la passation qui écrit le lieu et l'application
 * sous les vrais CHECK, le comptoir qui ne demande aucun montant, l'annulation
 * dont l'e-mail part pour un prépayé et jamais pour une application, et la
 * référence complétée une fois sous le vrai déclencheur. Jours relatifs
 * (`serviceDay`).
 */
import type { AdminOrderView, CreatedPickupResponse, OrderHandoverView } from "@lfd/contracts";
import type {
  AdminOrderEstimateView,
  CounterParticularPlacedOrderResponse,
  ShopTillOrdersReportView,
} from "@lfd/backoffice-contracts";

import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ROUTE = "/admin/counter/particular-orders";
const PARTICULAR_SUB = "auth0|prepaye-particulier";
const SERVICE_DAY = serviceDay();
const WINDOW = { start: "07:00", end: "08:00" };
const LINES = [{ sku: "VIE-001-1", quantity: 6 }];

const PREPAID = { venue: "shop_till_prepaid" } as const;
const THIRD_PARTY = { venue: "third_party_app", appName: " Uber Eats " } as const;

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: E2E_STAFF_SUB, scopes: [] }),
};

let ctx: E2eContext;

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
  ctx.app.get(PricingMaterialsCache).invalidate();
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);

/** Un point de retrait, et une commande d'un particulier notée au comptoir sous ce règlement. */
async function placedAtCounter(settlement: Readonly<Record<string, unknown>>): Promise<string> {
  const particular = await createUser(ctx.prisma, { auth0Sub: PARTICULAR_SUB });
  const site = jsonBody<CreatedPickupResponse>(
    await staff()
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
    settlement,
    fulfillmentMethod: "pickup",
    pickupAddressId: site,
    requestedDeliveryDate: SERVICE_DAY,
    requestedWindow: WINDOW,
    note: "",
    lines: LINES,
  };
  const seen = jsonBody<AdminOrderEstimateView>(
    await staff().post(`${ROUTE}/estimate`).send(basket).expect(200),
  );
  const placed = jsonBody<CounterParticularPlacedOrderResponse>(
    await staff()
      .post(ROUTE)
      .set(INTENT_KEY, freshIntent())
      .send({ ...basket, expectedTotalCents: seen.amounts?.totalCents })
      .expect(201),
  );
  await ctx.drain();
  return placed.id;
}

function settlementOf(orderId: string) {
  return ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      paymentStatus: true,
      settlementVenue: true,
      thirdPartyAppId: true,
      thirdPartyAppName: true,
      thirdPartyOrderReference: true,
    },
  });
}

function mailsOf(orderId: string, template: string): Promise<number> {
  return ctx.prisma.mailRequest.count({
    where: { template, idempotencyKey: { contains: orderId } },
  });
}

async function cancel(orderId: string): Promise<void> {
  await staff()
    .post(`/admin/orders/${orderId}/cancel`)
    .send({ reason: "Le client a appelé : il ne vient plus" })
    .expect(204);
  await ctx.drain();
}

describe("la passation", () => {
  it("prépayée en boutique : le lieu, rien d'attendu chez nous, sans application", async () => {
    const orderId = await placedAtCounter(PREPAID);

    expect(await settlementOf(orderId)).toEqual({
      paymentStatus: "not_required",
      settlementVenue: "shop_till_prepaid",
      thirdPartyAppId: null,
      thirdPartyAppName: null,
      thirdPartyOrderReference: null,
    });
  });

  it("réglée par une application : son nom rogné, « Autre » sans id, la référence à compléter", async () => {
    const orderId = await placedAtCounter(THIRD_PARTY);

    expect(await settlementOf(orderId)).toEqual({
      paymentStatus: "not_required",
      settlementVenue: "third_party_app",
      thirdPartyAppId: null,
      thirdPartyAppName: "Uber Eats",
      thirdPartyOrderReference: null,
    });
  });

  it("refuse un nom d'application vide dès l'estimation (400)", async () => {
    const particular = await createUser(ctx.prisma, { auth0Sub: PARTICULAR_SUB });
    const response = await staff()
      .post(`${ROUTE}/estimate`)
      .send({
        buyerUserId: particular.id,
        settlement: { venue: "third_party_app", appName: "  " },
        fulfillmentMethod: "pickup",
        pickupAddressId: "site_absent",
        requestedDeliveryDate: SERVICE_DAY,
        requestedWindow: WINDOW,
        note: "",
        lines: LINES,
      })
      .expect(400);

    expect(JSON.stringify(response.body)).toMatch(/application tierce/u);
  });

  it("l'accusé part pour un prépayé en boutique", async () => {
    const orderId = await placedAtCounter(PREPAID);

    expect(await mailsOf(orderId, "customer.order-placed")).toBe(1);
  });

  it("🔴 aucun accusé pour une application tierce : elle tient la relation", async () => {
    const orderId = await placedAtCounter(THIRD_PARTY);

    expect(await mailsOf(orderId, "customer.order-placed")).toBe(0);
  });
});

describe("le retrait", () => {
  it.each([
    ["prépayée en boutique", PREPAID],
    ["réglée par une application", THIRD_PARTY],
  ])("%s : le comptoir n'a aucun montant à encaisser", async (_, settlement) => {
    const orderId = await placedAtCounter(settlement);

    const view = jsonBody<OrderHandoverView>(
      await staff().get(`/admin/handover/order/${orderId}`).expect(200),
    );

    expect(view.settleAtShopTill).toBeNull();
    expect(view.blockedReason ?? "").not.toMatch(/pas réglée/u);
  });
});

describe("ce que le comptoir et la fiche disent du règlement", () => {
  const read = async (orderId: string) => ({
    handover: jsonBody<OrderHandoverView>(
      await staff().get(`/admin/handover/order/${orderId}`).expect(200),
    ),
    detail: jsonBody<AdminOrderView>(await staff().get(`/admin/orders/${orderId}`).expect(200)),
  });

  it("prépayée en boutique : « déjà réglé en boutique »", async () => {
    const { handover, detail } = await read(await placedAtCounter(PREPAID));

    expect(handover.settledOutside).toEqual({ venue: "shop_till_prepaid" });
    expect(detail.settledOutside).toEqual({ venue: "shop_till_prepaid" });
  });

  it("réglée par une application : son nom, la référence « non notée » puis notée", async () => {
    const orderId = await placedAtCounter(THIRD_PARTY);
    const before = await read(orderId);
    await staff()
      .post(`${ROUTE}/${orderId}/third-party-reference`)
      .set(INTENT_KEY, freshIntent())
      .send({ orderReference: "UE-4471" })
      .expect(204);
    const after = await read(orderId);

    const unnoted = { venue: "third_party_app", appName: "Uber Eats", orderReference: null };
    expect(before.handover.settledOutside).toEqual(unnoted);
    expect(before.detail.settledOutside).toEqual(unnoted);
    expect(after.handover.settledOutside).toEqual({ ...unnoted, orderReference: "UE-4471" });
    expect(after.detail.settledOutside).toEqual({ ...unnoted, orderReference: "UE-4471" });
  });
});

describe("l'annulation", () => {
  it("prépayée en boutique : annulée, et l'e-mail au client part", async () => {
    const orderId = await placedAtCounter(PREPAID);

    await cancel(orderId);

    expect(await mailsOf(orderId, "customer.order-cancelled")).toBe(1);
    expect(await settlementOf(orderId)).toMatchObject({ paymentStatus: "not_required" });
  });

  it("🔴 réglée par une application : annulée, sans aucun e-mail au client", async () => {
    const orderId = await placedAtCounter(THIRD_PARTY);

    await cancel(orderId);

    const { status } = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: { status: true },
    });
    expect(status).toBe("cancelled");
    expect(await mailsOf(orderId, "customer.order-cancelled")).toBe(0);
    expect(await mailsOf(orderId, "customer.order-placed")).toBe(0);
  });
});

describe("la référence de l'application", () => {
  const record = (orderId: string, orderReference: string) =>
    staff()
      .post(`${ROUTE}/${orderId}/third-party-reference`)
      .set(INTENT_KEY, freshIntent())
      .send({ orderReference });

  it("🔴 se complète une fois, au journal de la commande, puis ne se réécrit plus", async () => {
    const orderId = await placedAtCounter(THIRD_PARTY);

    await record(orderId, " UE-4471 ").expect(204);
    const second = await record(orderId, "UE-9999").expect(409);

    expect(JSON.stringify(second.body)).toMatch(/UE-4471/u);
    expect(await settlementOf(orderId)).toMatchObject({ thirdPartyOrderReference: "UE-4471" });
    expect(
      await ctx.prisma.activityEvent.count({
        where: { type: "order.third_party_reference_recorded", subjectId: orderId },
      }),
    ).toBe(1);
  });

  it("refuse une commande prépayée en boutique (409)", async () => {
    const orderId = await placedAtCounter(PREPAID);

    await record(orderId, "UE-1").expect(409);
  });

  it("refuse une référence blanche (400)", async () => {
    const orderId = await placedAtCounter(THIRD_PARTY);

    await record(orderId, "   ").expect(400);
  });
});

describe("le rapport « réglées hors système »", () => {
  function report(): Promise<ShopTillOrdersReportView> {
    return staff()
      .get(`/admin/growth/shop-till-orders?from=${SERVICE_DAY}&to=${SERVICE_DAY}`)
      .expect(200)
      .then((response) => jsonBody<ShopTillOrdersReportView>(response));
  }

  it("range une commande réglée par une application dans son groupe, jamais dans `rows`", async () => {
    await placedAtCounter(THIRD_PARTY);

    const view = await report();

    expect(view.rows).toEqual([]);
    expect(view.groups).toEqual([
      {
        mode: "third_party_app",
        appName: "Uber Eats",
        rows: [
          expect.objectContaining({
            day: SERVICE_DAY,
            pickupLabel: "La Boutique",
            orderedCount: 1,
          }),
        ],
      },
    ]);
  });

  it("range une commande prépayée en boutique dans son groupe, jamais dans `rows`", async () => {
    await placedAtCounter(PREPAID);

    const view = await report();

    expect(view.rows).toEqual([]);
    expect(view.groups).toEqual([
      expect.objectContaining({ mode: "shop_till_prepaid", appName: null }),
    ]);
  });
});
