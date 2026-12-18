/**
 * E2E de la **liste des applications tierces** et de son choix à la saisie du
 * comptoir (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 8.2).
 *
 * Ce qui ne se prouve qu'ici : l'index unique `lower(btrim(name))` qui tient
 * l'agrégat, l'archivage qui n'efface rien, le refus d'« Autre » lu dans la
 * vraie table, et le nom copié sur la commande sous le vrai CHECK. Jours
 * relatifs (`serviceDay`).
 */
import type { CreatedPickupResponse } from "@lfd/contracts";
import type {
  AdminOrderEstimateView,
  CounterParticularPlacedOrderResponse,
  ThirdPartyAppsView,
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

const APPS = "/admin/third-party-apps";
const ORDERS = "/admin/counter/particular-orders";
const WINDOW = { start: "07:00", end: "08:00" };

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

async function created(name: string): Promise<string> {
  const response = await staff().post(APPS).set(INTENT_KEY, freshIntent()).send({ name });
  expect(response.status).toBe(201);
  return jsonBody<{ id: string }>(response).id;
}

async function listed(archived: boolean): Promise<ThirdPartyAppsView> {
  return jsonBody<ThirdPartyAppsView>(
    await staff()
      .get(`${APPS}?archived=${String(archived)}`)
      .expect(200),
  );
}

describe("la liste des applications tierces", () => {
  it("crée rogné, renomme, archive sans effacer, désarchive", async () => {
    const id = await created("  Uber Eats ");
    await staff()
      .put(`${APPS}/${id}`)
      .set(INTENT_KEY, freshIntent())
      .send({ name: "UberEats" })
      .expect(204);
    await staff().post(`${APPS}/${id}/archive`).set(INTENT_KEY, freshIntent()).expect(204);

    expect((await listed(false)).apps).toEqual([]);
    expect((await listed(true)).apps).toEqual([
      { id, name: "UberEats", archivedAt: expect.any(String) as string },
    ]);

    await staff().post(`${APPS}/${id}/unarchive`).set(INTENT_KEY, freshIntent()).expect(204);
    expect((await listed(false)).apps).toEqual([{ id, name: "UberEats", archivedAt: null }]);
  });

  it("🔴 refuse deux noms égaux sans casse ni espaces, archivées comprises (409)", async () => {
    const id = await created("Deliveroo");
    await staff().post(`${APPS}/${id}/archive`).set(INTENT_KEY, freshIntent()).expect(204);

    const response = await staff()
      .post(APPS)
      .set(INTENT_KEY, freshIntent())
      .send({ name: " DELIVEROO" })
      .expect(409);

    expect(JSON.stringify(response.body)).toMatch(/désarchivez-la/u);
    expect(await ctx.prisma.thirdPartyApp.count()).toBe(1);
  });

  it("refuse un filtre inconnu et un nom vide (400)", async () => {
    await staff().get(`${APPS}?tout=1`).expect(400);
    await staff().post(APPS).set(INTENT_KEY, freshIntent()).send({ name: "   " }).expect(400);
  });
});

/** Un particulier, un point de retrait, et le panier estimé sous ce règlement. */
async function basketWith(settlement: Readonly<Record<string, unknown>>) {
  const particular = await createUser(ctx.prisma, { auth0Sub: "auth0|tierce-particulier" });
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
  return {
    buyerUserId: particular.id,
    settlement,
    fulfillmentMethod: "pickup",
    pickupAddressId: site,
    requestedDeliveryDate: serviceDay(),
    requestedWindow: WINDOW,
    note: "",
    lines: [{ sku: "VIE-001-1", quantity: 6 }],
  };
}

describe("le choix à la saisie du comptoir", () => {
  it("choisie dans la liste : l'id, et le nom du moment copié sur la commande", async () => {
    const appId = await created("Uber Eats");
    const basket = await basketWith({ venue: "third_party_app", appId, appName: "ignoré" });
    const seen = jsonBody<AdminOrderEstimateView>(
      await staff().post(`${ORDERS}/estimate`).send(basket).expect(200),
    );

    const placed = jsonBody<CounterParticularPlacedOrderResponse>(
      await staff()
        .post(ORDERS)
        .set(INTENT_KEY, freshIntent())
        .send({ ...basket, expectedTotalCents: seen.amounts?.totalCents })
        .expect(201),
    );

    expect(
      await ctx.prisma.order.findUniqueOrThrow({
        where: { id: placed.id },
        select: { settlementVenue: true, thirdPartyAppId: true, thirdPartyAppName: true },
      }),
    ).toEqual({
      settlementVenue: "third_party_app",
      thirdPartyAppId: appId,
      thirdPartyAppName: "Uber Eats",
    });
  });

  it("🔴 « Autre » au nom d'une application proposée : refusé dès l'estimation, avec la phrase", async () => {
    await created("Uber Eats");
    const basket = await basketWith({ venue: "third_party_app", appName: " uber eats" });

    const response = await staff().post(`${ORDERS}/estimate`).send(basket).expect(409);

    expect(JSON.stringify(response.body)).toMatch(/Uber Eats » est dans la liste/u);
  });

  it("une application archivée n'est plus choisie, mais son nom passe en « Autre »", async () => {
    const appId = await created("Deliveroo");
    await staff().post(`${APPS}/${appId}/archive`).set(INTENT_KEY, freshIntent()).expect(204);
    const basket = await basketWith({ venue: "third_party_app", appId });

    await staff().post(`${ORDERS}/estimate`).send(basket).expect(409);
    await staff()
      .post(`${ORDERS}/estimate`)
      .send({ ...basket, settlement: { venue: "third_party_app", appName: "Deliveroo" } })
      .expect(200);
  });
});
