/**
 * E2E de la **livraison d'un particulier par l'équipe** (décidé par Hugo le
 * 2026-12-29, `documentation/livraisons/clientele/livraison-par-clientele.md`) :
 * le réglage de l'équipe à part de celui du client, une commande déjà réglée hors
 * système saisie ou passée en livraison, et « Offrir la livraison ».
 *
 * Ce qui ne se prouve qu'ici : le même réglage qui refuse le client et admet
 * l'équipe, les CHECK et le déclencheur du port offert, et la route publique.
 */
import type { CreatedPickupResponse, OrderRevisionQuoteView } from "@lfd/contracts";
import type {
  AdminOrderEstimateView,
  CounterParticularPlacedOrderResponse,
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
const PARTICULAR_SUB = "auth0|livre-par-l-equipe";
const ZONE_FEE_CENTS = 800;
const THIRD_PARTY = { venue: "third_party_app", appName: "Facturation externe" } as const;
const ADDRESS = {
  label: "",
  ligne1: "1 rue des Lilas",
  ligne2: "",
  codePostal: "75002",
  ville: "Paris",
  pays: "France",
};

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: E2E_STAFF_SUB, scopes: [] }),
};

let ctx: E2eContext;
let buyerUserId: string;
let site: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: AdminTokenVerifier, value: stubAdminVerifier }],
  });
});

afterAll(async () => {
  await ctx.close();
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);

beforeEach(async () => {
  await ctx.reset();
  buyerUserId = (await createUser(ctx.prisma, { auth0Sub: PARTICULAR_SUB })).id;
  site = jsonBody<CreatedPickupResponse>(
    await staff()
      .post("/admin/pickup-addresses")
      .set(INTENT_KEY, freshIntent())
      .send({ ...ADDRESS, label: "La Boutique", discounts: { b2b: null, b2c: null } })
      .expect(201),
  ).id;
  await staff()
    .post("/admin/delivery-zones")
    .set(INTENT_KEY, freshIntent())
    .send({
      label: "Paris",
      postalPrefixes: ["75"],
      fee: { mode: "amount", cents: ZONE_FEE_CENTS },
    })
    .expect(201);
  await ctx.prisma.$executeRawUnsafe("SELECT public.bascule_des_promotions()");
  ctx.app.get(PricingMaterialsCache).invalidate();
  // Comme en production : fermée au client, ouverte à l'équipe.
  await openTo({ openToB2c: false, openToB2cStaff: true });
});

async function openTo(patch: Readonly<Record<string, boolean>>): Promise<void> {
  await staff().patch("/admin/delivery-availability").send(patch).expect(204);
}

const PICKUP = () => ({
  fulfillmentMethod: "pickup",
  deliveryAddress: null,
  pickupAddressId: site,
});
const DELIVERY = () => ({
  fulfillmentMethod: "delivery",
  deliveryAddress: ADDRESS,
  pickupAddressId: null,
  // À échéance, le mode de la production : une heure limite, sans début.
  requestedWindow: { start: null, end: "08:00" },
});

function content(route: Readonly<Record<string, unknown>>) {
  return {
    requestedDeliveryDate: serviceDay(),
    requestedWindow: { start: "07:00", end: "08:00" },
    ...route,
    note: "",
    lines: [{ sku: "VIE-001-1", quantity: 6 }],
  };
}

async function estimate(body: Readonly<Record<string, unknown>>): Promise<AdminOrderEstimateView> {
  return jsonBody<AdminOrderEstimateView>(
    await staff().post(`${ROUTE}/estimate`).send(body).expect(200),
  );
}

async function place(body: Readonly<Record<string, unknown>>): Promise<string> {
  const seen = await estimate(body);
  expect(seen.refusal).toBeNull();
  const placed = await staff()
    .post(ROUTE)
    .set(INTENT_KEY, freshIntent())
    .send({ ...body, expectedTotalCents: seen.amounts?.totalCents })
    .expect(201);
  return jsonBody<CounterParticularPlacedOrderResponse>(placed).id;
}

/** Devis puis modification par l'équipe. */
async function revise(id: string, wanted: Readonly<Record<string, unknown>>): Promise<void> {
  const quote = jsonBody<OrderRevisionQuoteView>(
    await staff().post(`/admin/orders/${id}/revisions/quote`).send(wanted).expect(200),
  );
  await staff()
    .post(`/admin/orders/${id}/revisions`)
    .send({ ...wanted, expectedRevision: quote.revision, expectedTotalCents: quote.totalCents })
    .expect(200);
}

function frozen(id: string) {
  return ctx.prisma.order.findUniqueOrThrow({
    where: { id },
    select: {
      fulfillmentMethod: true,
      deliveryFeeCents: true,
      deliveryOffered: true,
      settlementVenue: true,
      revision: true,
    },
  });
}

describe("à la saisie", () => {
  it("livre une commande déjà réglée, aux frais de la zone", async () => {
    const id = await place({ buyerUserId, settlement: THIRD_PARTY, ...content(DELIVERY()) });

    expect(await frozen(id)).toEqual({
      fulfillmentMethod: "delivery",
      deliveryFeeCents: ZONE_FEE_CENTS,
      deliveryOffered: false,
      settlementVenue: "third_party_app",
      revision: 0,
    });
  });

  it("offre la livraison quand l'équipe le coche", async () => {
    const id = await place({
      buyerUserId,
      settlement: THIRD_PARTY,
      offerDelivery: true,
      ...content(DELIVERY()),
    });

    expect(await frozen(id)).toMatchObject({ deliveryFeeCents: 0, deliveryOffered: true });
  });

  it("refuse de livrer une commande à payer au retrait", async () => {
    const view = await estimate({ buyerUserId, ...content(DELIVERY()) });

    expect(view.refusal?.code).toBe("orders.shop_till.not_pickup");
  });

  it("refuse l'équipe aussi quand son réglage est fermé", async () => {
    await openTo({ openToB2cStaff: false });

    const view = await estimate({ buyerUserId, settlement: THIRD_PARTY, ...content(DELIVERY()) });

    expect(view.refusal?.code).toBe("orders.delivery.closed_for_audience");
    expect((await staff().get(`${ROUTE}/delivery`).expect(200)).body).toEqual({
      open: false,
      windowMode: "deadline",
    });
  });
});

describe("à la modification", () => {
  const pickedUp = () => place({ buyerUserId, settlement: THIRD_PARTY, ...content(PICKUP()) });

  it("passe en livraison aux frais de la zone, puis offre la livraison", async () => {
    const id = await pickedUp();

    await revise(id, content(DELIVERY()));
    expect(await frozen(id)).toMatchObject({
      fulfillmentMethod: "delivery",
      deliveryFeeCents: ZONE_FEE_CENTS,
      deliveryOffered: false,
      revision: 1,
    });

    // Ne changer QUE l'offre est un changement, et il se garde ensuite.
    await revise(id, { ...content(DELIVERY()), offerDelivery: true });
    await revise(id, { ...content(DELIVERY()), note: "Sonner deux fois" });
    expect(await frozen(id)).toMatchObject({
      deliveryFeeCents: 0,
      deliveryOffered: true,
      revision: 3,
    });
  });

  it("à heure fixe, posée par l'équipe ; le client ne peut pas la demander", async () => {
    const id = await pickedUp();
    const exact = { start: "18:30", end: "18:30" };
    await revise(id, { ...content(DELIVERY()), requestedWindow: exact });

    const row = await ctx.prisma.order.findUniqueOrThrow({
      where: { id },
      select: { fulfillment: true },
    });
    expect(row.fulfillment).toMatchObject({ window: { value: exact } });

    await openTo({ openToB2c: true });
    const asked = { ...content(DELIVERY()), requestedWindow: { start: "19:00", end: "19:00" } };
    const refused = await ctx
      .asSub(PARTICULAR_SUB)
      .post(`/orders/${id}/revisions/quote`)
      .send(asked)
      .expect(400);
    expect(refused.body).toMatchObject({ code: "orders.fulfillment.exact_not_offered" });
    // Corriger sa note garde l'heure déjà convenue.
    await ctx
      .asSub(PARTICULAR_SUB)
      .post(`/orders/${id}/revisions/quote`)
      .send({ ...asked, requestedWindow: exact, note: "Interphone Neveux" })
      .expect(200);
  });

  it("n'offre rien sur un retrait : la commande ne garde aucune livraison offerte", async () => {
    const id = await pickedUp();

    await revise(id, { ...content(PICKUP()), note: "Pour 17 h", offerDelivery: true });

    expect((await frozen(id)).deliveryOffered).toBe(false);
  });

  it("🔴 le client n'obtient pas la livraison ouverte à la seule équipe", async () => {
    const id = await pickedUp();

    const response = await ctx
      .asSub(PARTICULAR_SUB)
      .post(`/orders/${id}/revisions/quote`)
      .send(content(DELIVERY()))
      .expect(409);

    expect(response.body).toMatchObject({ code: "orders.delivery.closed_for_audience" });
  });
});

describe("ce que la boutique apprend", () => {
  it("la route publique dit fermé, et tait le réglage de l'équipe", async () => {
    const response = await ctx.http().get("/delivery-availability").expect(200);

    expect(response.body).toMatchObject({ openToB2c: false });
    expect(response.body).not.toHaveProperty("openToB2cStaff");
  });
});
