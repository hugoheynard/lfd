/**
 * E2E du **réglage « Fiches du comptoir »** — à quelles promotions a droit
 * une fiche sans compte saisie par l'équipe
 * (`documentation/promotions/plan-fiche-comptoir-et-promotions.md`).
 *
 * Ce qui ne se prouve qu'ici : la ligne posée par la migration, le CHECK de
 * `orders.promotion_buyer_kind`, le fait écrit dans la vraie boîte d'envoi, et
 * le prix réel d'une saisie au comptoir sous chaque réglage — la porte reste
 * `registered` (CHECK `orders_buyer_kind_guest_shape`), le public suit la
 * fiche. Les fenêtres sont relatives (`daysAgo`, `serviceDay`).
 */
import type { CreatedPickupResponse } from "@lfd/contracts";
import type {
  AdminOrderEstimateView,
  CounterFichePromotionAudienceView,
  CounterParticularPlacedOrderResponse,
} from "@lfd/backoffice-contracts";

import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createGuest, createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const SETTING = "/admin/promotions/settings/counter-fiche-audience";
const ROUTE = "/admin/counter/particular-orders";
const CONNECTED_SUB = "auth0|fiche-connectee";
const SERVICE_DAY = serviceDay();
const WINDOW = { start: "07:00", end: "08:00" };
const LINES = [
  { sku: "VIE-001-1", quantity: 8 },
  { sku: "PAI-001-1", quantity: 4 },
];
const CHANGED = "promotion.counter_fiche_audience_changed";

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

async function setting(): Promise<CounterFichePromotionAudienceView> {
  return jsonBody<CounterFichePromotionAudienceView>(await staff().get(SETTING).expect(200));
}

async function change(audience: string, status = 204): Promise<void> {
  await staff().put(SETTING).send({ audience }).expect(status);
}

/**
 * Le réglage est une ligne que la migration pose ; `ctx.reset()` tronque les
 * tables. Les suites partent du défaut que la migration écrit.
 */
async function seedDefault(): Promise<void> {
  await ctx.prisma.counterFichePromotionPolicy.upsert({
    where: { id: "counter_fiche" },
    create: {
      id: "counter_fiche",
      counterFichePromotionAudience: "registered",
      revision: 0,
      changedAt: daysAgo(30),
      changedByStaffId: null,
    },
    update: {},
  });
}

describe("le réglage : lire et changer", () => {
  it("vaut « inscrits » par défaut", async () => {
    await seedDefault();

    await expect(setting()).resolves.toEqual({ audience: "registered" });
  });

  it("vaut « inscrits » même sans ligne : la lecture ne sème rien", async () => {
    await expect(setting()).resolves.toEqual({ audience: "registered" });
    expect(await ctx.prisma.counterFichePromotionPolicy.count()).toBe(0);
  });

  it("change, et écrit le fait dans la boîte d'envoi, avant et après", async () => {
    await seedDefault();

    await change("guest");

    await expect(setting()).resolves.toEqual({ audience: "guest" });
    const facts = await ctx.prisma.outboxMessage.findMany({ where: { type: CHANGED } });
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      key: `${CHANGED}:1`,
      payload: { from: "registered", to: "guest" },
    });
    const row = await ctx.prisma.counterFichePromotionPolicy.findUniqueOrThrow({
      where: { id: "counter_fiche" },
    });
    expect(row).toMatchObject({ revision: 1 });
    expect(row.changedByStaffId).not.toBeNull();
  });

  it("refuse (409) la valeur déjà en vigueur, sans second fait", async () => {
    await seedDefault();
    await change("none");

    await change("none", 409);

    expect(await ctx.prisma.outboxMessage.count({ where: { type: CHANGED } })).toBe(1);
  });

  it("refuse (400) une valeur inconnue", async () => {
    await change("individuals", 400);
  });
});

interface Scene {
  readonly site: string;
  readonly ficheId: string;
  readonly connectedId: string;
}

/** Un point de retrait, une fiche sans compte, une fiche avec compte, une promotion « inscrits ». */
async function scene(): Promise<Scene> {
  await seedDefault();
  const fiche = await createGuest(ctx.prisma, { email: "fiche-comptoir@test.fr" });
  const connected = await createUser(ctx.prisma, { auth0Sub: CONNECTED_SUB });
  const site = jsonBody<CreatedPickupResponse>(
    await staff()
      .post("/admin/pickup-addresses")
      .set(INTENT_KEY, freshIntent())
      .send({
        label: "Le Labo",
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
  await staff()
    .post("/admin/promotions")
    .set(INTENT_KEY, freshIntent())
    .send({
      internalName: "Merci d'être inscrit",
      label: { fr: "Inscrits", en: null, it: null },
      audienceLabels: { individuals: null, pros: null },
      reason: null,
      effect: { kind: "percent_off", value: 1_000 },
      ownFloor: null,
      validFrom: daysAgo(1),
      validTo: null,
      audiences: [{ kind: "individuals_registered", companyId: null }],
      fulfillment: { kind: "basket", pickup: { points: [site] }, delivery: "none" },
      scope: { mode: "all_except", rules: [] },
      conditions: [],
    })
    .expect(201);
  ctx.app.get(PricingMaterialsCache).invalidate();
  return { site, ficheId: fiche.id, connectedId: connected.id };
}

function basket(site: string, buyerUserId: string): Record<string, unknown> {
  return {
    buyerUserId,
    fulfillmentMethod: "pickup",
    pickupAddressId: site,
    requestedDeliveryDate: SERVICE_DAY,
    requestedWindow: WINDOW,
    note: "",
    lines: LINES,
  };
}

/** L'estimation puis la passation, au total que l'estimation annonce. */
async function placeAtCounter(site: string, buyerUserId: string) {
  const seen = jsonBody<AdminOrderEstimateView>(
    await staff().post(`${ROUTE}/estimate`).send(basket(site, buyerUserId)).expect(200),
  );
  const placed = jsonBody<CounterParticularPlacedOrderResponse>(
    await staff()
      .post(ROUTE)
      .set(INTENT_KEY, freshIntent())
      .send({ ...basket(site, buyerUserId), expectedTotalCents: seen.amounts?.totalCents })
      .expect(201),
  );
  const row = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: placed.id },
    select: { buyerKind: true, promotionBuyerKind: true, discountCents: true, totalCents: true },
  });
  return { seen, row };
}

describe("la saisie d'une fiche au comptoir suit le réglage", () => {
  it("« inscrits » (le défaut) : la fiche sans compte reçoit la promotion des inscrits", async () => {
    const { site, ficheId } = await scene();

    const { row } = await placeAtCounter(site, ficheId);

    expect(row).toMatchObject({ buyerKind: "registered", promotionBuyerKind: "registered" });
    expect(row.discountCents).toBeGreaterThan(0);
  });

  it.each([
    ["guest", "guest"],
    ["none", "unknown"],
  ])(
    "« %s » : la fiche sans compte ne la reçoit plus, l'estimation l'a dit d'avance",
    async (audience, expected) => {
      const { site, ficheId } = await scene();
      await change(audience);

      const { seen, row } = await placeAtCounter(site, ficheId);

      expect(row).toMatchObject({
        buyerKind: "registered",
        promotionBuyerKind: expected,
        discountCents: 0,
      });
      expect(seen.amounts?.totalCents).toBe(row.totalCents);
    },
  );

  it("une révision rechiffre avec le public figé, jamais avec le réglage du jour", async () => {
    const { site, ficheId } = await scene();
    await change("guest");
    const { seen } = await placeAtCounter(site, ficheId);
    const order = await ctx.prisma.order.findFirstOrThrow({
      where: { placedByUserId: ficheId },
      select: { id: true },
    });
    expect(seen.amounts).not.toBeNull();
    await change("registered");

    await staff()
      .post(`/admin/orders/${order.id}/revisions`)
      .set(INTENT_KEY, freshIntent())
      .send({
        expectedRevision: 0,
        requestedDeliveryDate: SERVICE_DAY,
        fulfillmentMethod: "pickup",
        pickupAddressId: site,
        requestedWindow: WINDOW,
        note: "",
        lines: [{ sku: "VIE-001-1", quantity: 10 }],
      })
      .expect(200);

    const row = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { revision: true, promotionBuyerKind: true, discountCents: true },
    });
    expect(row).toEqual({ revision: 1, promotionBuyerKind: "guest", discountCents: 0 });
  });

  it("une fiche avec compte reste une inscrite, quel que soit le réglage", async () => {
    const { site, connectedId } = await scene();
    await change("none");

    const { row } = await placeAtCounter(site, connectedId);

    expect(row).toMatchObject({ buyerKind: "registered", promotionBuyerKind: "registered" });
    expect(row.discountCents).toBeGreaterThan(0);
  });

  it("le CHECK refuse un public hors des trois valeurs", async () => {
    const { site, ficheId } = await scene();
    const { row } = await placeAtCounter(site, ficheId);
    const order = await ctx.prisma.order.findFirstOrThrow({
      where: { placedByUserId: ficheId, totalCents: row.totalCents },
      select: { id: true },
    });

    await expect(
      ctx.prisma
        .$executeRaw`UPDATE public.orders SET promotion_buyer_kind = 'none' WHERE id = ${order.id}`,
    ).rejects.toThrow(/orders_promotion_buyer_kind_check/);
  });
});
