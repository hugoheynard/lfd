/**
 * E2E de la **fiche particulier sans adresse e-mail**, ouverte au comptoir
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 8.5).
 *
 * Ce qui ne se prouve qu'ici : la ligne `users` écrite avec `email = ''` sous
 * le vrai `CHECK users_email_absent_shape`, deux fiches sans adresse jamais
 * rapprochées par le SQL, le canal `mail` qui n'écrit aucune demande pour un
 * destinataire vide, l'ajout de l'adresse sous son verrou, et le refus, par le
 * serveur, de l'annulation par le client d'une commande prépayée. Jours
 * relatifs (`serviceDay`).
 */
import type { CreatedIdResponse, CreatedPickupResponse } from "@lfd/contracts";
import type {
  AdminOrderEstimateView,
  CounterParticularCard,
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
import { createGuest, createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const PARTICULARS = "/admin/counter/particulars";
const ORDERS = "/admin/counter/particular-orders";
const SERVICE_DAY = serviceDay();
const WINDOW = { start: "07:00", end: "08:00" };
const LINES = [{ sku: "VIE-001-1", quantity: 6 }];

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

async function register(identity: Readonly<Record<string, string>>): Promise<string> {
  const response = await staff()
    .post(PARTICULARS)
    .set(INTENT_KEY, freshIntent())
    .send(identity)
    .expect(201);
  return jsonBody<CreatedIdResponse>(response).id;
}

function addEmail(userId: string, email: string) {
  return staff()
    .post(`${PARTICULARS}/${userId}/email`)
    .set(INTENT_KEY, freshIntent())
    .send({ email });
}

/** Un point de retrait, et une commande notée au comptoir pour `buyerUserId`. */
async function placedAtCounter(
  buyerUserId: string,
  settlement: Readonly<Record<string, unknown>>,
): Promise<string> {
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
    buyerUserId,
    settlement,
    fulfillmentMethod: "pickup",
    pickupAddressId: site,
    requestedDeliveryDate: SERVICE_DAY,
    requestedWindow: WINDOW,
    note: "",
    lines: LINES,
  };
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
  await ctx.drain();
  return placed.id;
}

describe("la fiche sans adresse", () => {
  it("s'inscrit avec prénom, nom et téléphone : l'absence s'écrit '' sur une fiche du comptoir", async () => {
    const id = await register({ firstName: "Jean", lastName: "Dupont", phone: "06 12 34 56 78" });

    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ email: "", firstName: "Jean", lastName: "Dupont", auth0Sub: null });
    expect(row.counterRegisteredAt).not.toBeNull();
  });

  /**
   * Régression : le CHECK n'admettait l'adresse vide que sur une fiche du
   * comptoir, et la première connexion d'un client dont le jeton ne porte pas
   * d'adresse rendait 500.
   */
  it("admet aussi le compte connecté dont le jeton ne portait pas d'adresse", async () => {
    await ctx.asSub("auth0|sans-adresse").get("/me").expect(200);

    const row = await ctx.prisma.user.findUniqueOrThrow({
      where: { auth0Sub: "auth0|sans-adresse" },
    });
    expect(row).toMatchObject({ email: "", counterRegisteredAt: null });
  });

  it("deux fiches sans adresse ne sont jamais confondues", async () => {
    const first = await register({ firstName: "Jean", phone: "06 11 11 11 11" });
    const second = await register({ firstName: "Jeanne", phone: "06 22 22 22 22" });

    expect(second).not.toBe(first);
    const cards = jsonBody<readonly CounterParticularCard[]>(
      await staff().get(PARTICULARS).query({ q: "jean" }).expect(200),
    );
    expect(cards.map((c) => [c.firstName, c.maskedEmail, c.hasEmail])).toEqual([
      ["Jean", "", false],
      ["Jeanne", "", false],
    ]);
  });

  it("une commande se passe, et aucun e-mail n'est demandé pour elle", async () => {
    const id = await register({ firstName: "Jean", phone: "06 12 34 56 78" });

    const orderId = await placedAtCounter(id, { venue: "shop_till" });

    expect(await ctx.prisma.order.count({ where: { id: orderId, placedByUserId: id } })).toBe(1);
    expect(
      await ctx.prisma.mailRequest.count({ where: { idempotencyKey: { contains: orderId } } }),
    ).toBe(0);
  });
});

describe("ajouter l'adresse", () => {
  it("pose l'adresse normalisée sur la fiche", async () => {
    const id = await register({ firstName: "Jean", phone: "06 12 34 56 78" });

    await addEmail(id, " Jean.Dupont@Gmail.com ").expect(204);

    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id } });
    expect(row.email).toBe("jean.dupont@gmail.com");
  });

  it("refuse l'adresse d'un invité de la boutique, en 409 lisible", async () => {
    await createGuest(ctx.prisma, {
      email: "pris@gmail.com",
      firstName: "Paul",
      phone: "07 00 00 00 00",
    });
    const id = await register({ firstName: "Jean", phone: "06 12 34 56 78" });

    const response = await addEmail(id, "PRIS@gmail.com").expect(409);

    expect(jsonBody<{ code: string }>(response).code).toBe(
      "account.counter_particular.email_taken",
    );
    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { id } });
    expect(row.email).toBe("");
  });

  it("refuse de remplacer une adresse déjà posée", async () => {
    const id = await register({ firstName: "Jean", phone: "06 12 34 56 78", email: "a@b.fr" });

    const response = await addEmail(id, "autre@b.fr").expect(409);

    expect(jsonBody<{ code: string }>(response).code).toBe("account.counter_particular.has_email");
  });
});

describe("l'annulation par le client d'une commande réglée ailleurs", () => {
  it("refuse, depuis l'espace du client, une commande prépayée à la boutique", async () => {
    const sub = "auth0|sans-email-prepaye";
    const particular = await createUser(ctx.prisma, { auth0Sub: sub });
    const orderId = await placedAtCounter(particular.id, { venue: "shop_till_prepaid" });

    const response = await ctx.asSub(sub).post(`/orders/${orderId}/cancel`).send({}).expect(409);

    expect(jsonBody<{ message: string }>(response).message).toBe(
      "Cette commande a été réglée à la boutique : l'annulation se demande à la boutique.",
    );
    const row = await ctx.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(row.status).not.toBe("cancelled");
  });
});
