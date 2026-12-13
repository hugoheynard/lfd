/**
 * E2E de la **livraison sur stock** saisie par le commercial (plan
 * `documentation/commandes/passation/plan-livraison-du-jour-sur-stock.md`,
 * § 4.1, § 4.2, lot D2).
 *
 * Un client appelle à 10 h : « livrez-moi des croissants cet après-midi ». Le
 * commercial passe une commande sur stock en livraison : la marchandise est
 * prise sur la vitrine du point de départ des tournées. Ce que seul le vrai
 * SQL prouve : la contrainte de base qui admet la `shelf` livrée, la vitrine
 * figée en `shelf_site_id`, la part comptée à ce point — qu'un retrait
 * suivant y voit déjà prise —, et les deux refus (pas de point de départ, un
 * créneau fini).
 *
 * Deux frontières doublées : la signature du jeton et la passerelle Stripe.
 */
import { instantToLocal, localToInstant } from "@lfd/contracts";
import type request from "supertest";

import { DayShelfStock } from "../src/lafoliecoffee/resupply/application/day-shelf-stock.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { CompanyStatus } from "../src/platform/database/client/client.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { cardGatewayDouble } from "./order-factory.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { switchResupplyOn } from "./resupply-switch.js";

const fakeGateway = cardGatewayDouble("pi_commercial_shelf_delivery");

const CROISSANT = "VIE-001-1";
const RECEIVED = 10;
const DELIVERED = 3;
/** La zone livre à l'échéance : une heure limite, sans début. */
const BEFORE_FIVE = { start: null, end: "17:00" };
/** Une échéance du matin, finie à l'heure figée de midi. */
const PAST_DEADLINE = "10:00";

/** Une heure d'aujourd'hui à Paris. */
function todayAt(time: string): Date {
  return localToInstant(instantToLocal(new Date()).day, time) ?? new Date();
}

const clock = new FixedClock(todayAt("12:00"));
let ctx: E2eContext;
let depotId = "";
let day = "";

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      { token: CardProviders, value: fakeGateway },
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
  day = instantToLocal(clock.now()).day;
  // Une tournée dessert l'adresse : sans elle, le refus de zone passerait avant.
  await ctx.prisma.deliveryZone.create({
    data: { postalPrefixes: ["73150"], label: "Val d'Isère", feeMode: "amount", feeValue: 0 },
  });
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);

/**
 * Le dépôt : une boutique ouverte de 7 h à 19 h, dix croissants reçus
 * aujourd'hui ; `departure` en fait le point de départ des tournées.
 */
async function seedDepot(departure: boolean): Promise<string> {
  const site = await ctx.prisma.site.create({
    data: {
      label: "Dépôt du Centre",
      ligne1: "1 place du Centre",
      ligne2: "",
      codePostal: "73150",
      ville: "Val d'Isère",
      pays: "France",
      deliveryDeparture: departure,
      opening: {
        publicOpening: { start: "07:00", end: "19:00" },
        proPickup: { start: "07:00", end: "19:00" },
      },
    },
    select: { id: true },
  });
  await staff()
    .post(`/admin/resupply-receipts/${site.id}/${day}/lines`)
    .send({ sku: CROISSANT, quantity: RECEIVED })
    .expect(204);
  return site.id;
}

interface Pro {
  readonly companyId: string;
  readonly userId: string;
  readonly addressId: string;
}

const ADDRESS = {
  label: "Restaurant",
  ligne1: "2 rue Neuve",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

/** Une adresse au carnet, livrée à l'échéance : la saisie de l'équipe n'admet que les inscrites. */
async function bookAddress(companyId: string): Promise<string> {
  const created = await staff()
    .post(`/admin/companies/${companyId}/delivery-addresses`)
    .set(INTENT_KEY, freshIntent())
    .send({
      ...ADDRESS,
      isDefault: true,
      specs: {
        signatureRequired: null,
        note: "",
        slotList: { mode: "everyday", slots: [] },
        deliveryContact: null,
        gps: null,
        windowMode: "deadline",
        deadlines: { mode: "everyday", times: [PAST_DEADLINE, BEFORE_FIVE.end] },
      },
    })
    .expect(201);
  return jsonBody<{ id: string }>(created).id;
}

/** Un pro actif au crédit accordé, et son acheteur. */
async function seedCreditedPro(key: string): Promise<Pro> {
  const user = await createUser(ctx.prisma, { auth0Sub: `auth0|${key}`, email: `${key}@d2.fr` });
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: ["monthly"] },
  });
  await attachTo(ctx.prisma, user.id, company.id);
  return { companyId: company.id, userId: user.id, addressId: await bookAddress(company.id) };
}

interface Window {
  readonly start: string | null;
  readonly end: string;
}

/** La saisie du commercial : sur la vitrine, aujourd'hui. */
function shelfBody(pro: Pro, quantity: number): Record<string, unknown> {
  return {
    companyId: pro.companyId,
    buyerUserId: pro.userId,
    settlement: "account",
    supply: "shelf",
    requestedDeliveryDate: day,
    lines: [{ sku: CROISSANT, quantity }],
  };
}

function deliveryBody(pro: Pro, window: Window, quantity = DELIVERED): Record<string, unknown> {
  return {
    ...shelfBody(pro, quantity),
    fulfillmentMethod: "delivery",
    pickupAddressId: null,
    requestedWindow: window,
    deliveryAddressId: pro.addressId,
    deliveryAddress: ADDRESS,
  };
}

function pickupBody(pro: Pro, quantity: number): Record<string, unknown> {
  return {
    ...shelfBody(pro, quantity),
    fulfillmentMethod: "pickup",
    pickupAddressId: depotId,
    requestedWindow: { start: "16:00", end: "17:00" },
  };
}

function placing(body: Record<string, unknown>): request.Test {
  return staff().post("/admin/orders").set(INTENT_KEY, freshIntent()).send(body);
}

async function croissantsLeft(): Promise<number | undefined> {
  const lines = await ctx.app.get(DayShelfStock).at(depotId, day);
  return lines.find((line) => line.sku === CROISSANT)?.estimatedStock;
}

describe("Livraison sur stock — la saisie du commercial (D2)", () => {
  it("passe, prise sur la vitrine du point de départ, et un retrait suivant voit le stock diminué", async () => {
    depotId = await seedDepot(true);
    const pro = await seedCreditedPro("pro-livre");

    const { id } = jsonBody<{ readonly id: string }>(
      await placing(deliveryBody(pro, BEFORE_FIVE)).expect(201),
    );

    expect(
      await ctx.prisma.order.findUniqueOrThrow({
        where: { id },
        select: { supply: true, fulfillmentMethod: true, shelfSiteId: true, entryOrigin: true },
      }),
    ).toEqual({
      supply: "shelf",
      fulfillmentMethod: "delivery",
      shelfSiteId: depotId,
      entryOrigin: "commercial",
    });
    expect(await croissantsLeft()).toBe(RECEIVED - DELIVERED);

    // Le reste compte la livraison : un retrait qui demanderait le stock reçu
    // entier est refusé, celui qui tient dans le reste passe.
    const other = await seedCreditedPro("pro-retire");
    const short = await placing(pickupBody(other, RECEIVED)).expect(409);
    expect(jsonBody<{ code: string }>(short).code).toBe("orders.shelf.stock_short");
    await placing(pickupBody(other, RECEIVED - DELIVERED)).expect(201);
    expect(await croissantsLeft()).toBe(0);
  });

  it("refuse la livraison quand aucun point ne fait départ des tournées, sans rien prendre", async () => {
    depotId = await seedDepot(false);
    const pro = await seedCreditedPro("pro-sans-depart");

    const refused = await placing(deliveryBody(pro, BEFORE_FIVE)).expect(409);

    expect(jsonBody<{ code: string }>(refused).code).toBe(
      "orders.shelf.delivery_without_departure",
    );
    expect(await ctx.prisma.order.count()).toBe(0);
    expect(await croissantsLeft()).toBe(RECEIVED);
  });

  it("le comptoir ne livre pas sur stock : seule la saisie du commercial en a la porte", async () => {
    depotId = await seedDepot(true);
    const pro = await seedCreditedPro("pro-comptoir");

    const refused = await placing({
      ...deliveryBody(pro, BEFORE_FIVE),
      entryOrigin: "counter",
    }).expect(400);

    expect(jsonBody<{ code: string }>(refused).code).toBe("orders.shelf.not_pickup");
    expect(await croissantsLeft()).toBe(RECEIVED);
  });

  it("refuse un créneau de livraison déjà fini, dans les mots de la livraison", async () => {
    depotId = await seedDepot(true);
    const pro = await seedCreditedPro("pro-trop-tard");

    const refused = await placing(deliveryBody(pro, { start: null, end: PAST_DEADLINE })).expect(
      409,
    );

    expect(jsonBody<{ code: string }>(refused).code).toBe("orders.shelf.delivery_slot_past");
    expect(await ctx.prisma.order.count()).toBe(0);
    expect(await croissantsLeft()).toBe(RECEIVED);
  });
});

/** Un commercial dont le rôle ne porte que la saisie d'une commande. */
async function orderEntryOnly(): Promise<string> {
  const key = "saisie-seule";
  await staff()
    .post("/admin/staff-roles")
    .send({ key, label: key, grants: [{ resource: "b2b_place_order", action: "write" }] })
    .expect(201);
  const sub = `staff-${key}`;
  await ctx.prisma.staffUser.create({
    data: {
      firstName: "Test",
      lastName: key,
      email: `${key}@lfc.test`,
      role: null,
      roleKey: key,
      status: "active",
      auth0Id: sub,
    },
  });
  return sub;
}

describe("Livraison sur stock — la vitrine lue par la saisie (§ 7)", () => {
  it("un commercial qui ne peut que saisir lit la vitrine du point de départ, nommée", async () => {
    depotId = await seedDepot(true);
    const sub = await orderEntryOnly();

    // Les réglages de la livraison lui restent fermés : c'est ce que la route contourne.
    await ctx.asSub(sub).get("/admin/delivery/departure").expect(403);
    const read = await ctx.asSub(sub).get("/admin/orders/shelf-delivery-source").expect(200);

    expect(jsonBody(read)).toEqual({
      point: { pickupAddressId: depotId, label: "Dépôt du Centre" },
    });
  });

  it("sans point de départ des tournées, la vitrine est `null`", async () => {
    await seedDepot(false);
    const sub = await orderEntryOnly();

    const read = await ctx.asSub(sub).get("/admin/orders/shelf-delivery-source").expect(200);

    expect(jsonBody(read)).toEqual({ point: null });
  });
});

describe("Livraison sur stock — le reste de la vitrine lu par la saisie (§ 7)", () => {
  it("un commercial qui ne peut que saisir lit le reste du jour, et le voit diminuer après une commande sur stock", async () => {
    depotId = await seedDepot(true);
    const sub = await orderEntryOnly();
    const pro = await seedCreditedPro("pro-reste");
    const remaining = async (): Promise<number | undefined> => {
      const read = await ctx.asSub(sub).get(`/admin/orders/shelf-stock/${depotId}`).expect(200);
      const view = jsonBody<{
        readonly stock: readonly { readonly sku: string; readonly estimatedStock: number }[];
      }>(read);
      return view.stock.find((line) => line.sku === CROISSANT)?.estimatedStock;
    };

    // Les reçus du comptoir lui restent fermés : c'est ce que la route contourne.
    await ctx.asSub(sub).get(`/admin/resupply-receipts/${depotId}/${day}`).expect(403);
    expect(await remaining()).toBe(RECEIVED);

    await placing(deliveryBody(pro, BEFORE_FIVE)).expect(201);

    expect(await remaining()).toBe(RECEIVED - DELIVERED);
  });
});
