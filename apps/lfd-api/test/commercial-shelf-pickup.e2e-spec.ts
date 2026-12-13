/**
 * E2E du **« Retrait boutique sur stock »** saisi par le commercial (plan
 * `documentation/commandes/passation/plan-retrait-du-jour-sur-stock.md`, R1).
 *
 * Un client appelle le matin : « mettez-moi des croissants de côté, je passe à
 * 16 h ». Le commercial passe une commande sur la vitrine du point, pour
 * aujourd'hui, à une heure à venir — sans le raccourci du comptoir. Ce que
 * seul le vrai SQL prouve : la part prise sur le stock du jour, la marque et
 * l'origine posées en base, le réglage « jour même » qui ne la ferme pas, et
 * le créneau fini refusé à la passation comme à l'estimation.
 *
 * Deux frontières doublées : la signature du jeton et la passerelle Stripe.
 */
import { instantToLocal, localToInstant, type HandoverQueueView } from "@lfd/contracts";
import { type AdminOrderEstimateView } from "@lfd/backoffice-contracts";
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

const fakeGateway = cardGatewayDouble("pi_commercial_shelf");

const CROISSANT = "VIE-001-1";
const RECEIVED = 10;

/** Une heure d'aujourd'hui à Paris. */
function todayAt(time: string): Date {
  return localToInstant(instantToLocal(new Date()).day, time) ?? new Date();
}

const clock = new FixedClock(todayAt("12:00"));
let ctx: E2eContext;
let siteId = "";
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

// 🔴 Aucun réglage « jour même » n'est ouvert ici : le geste ne doit pas en
// dépendre (Hugo, 2026-11-29 — « même si le réglage est off »).
beforeEach(async () => {
  await ctx.reset();
  await switchResupplyOn(ctx);
  clock.set(todayAt("12:00"));
  day = instantToLocal(clock.now()).day;
  siteId = await seedShop();
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);

/** Une boutique ouverte de 7 h à 19 h, dix croissants reçus aujourd'hui. */
async function seedShop(): Promise<string> {
  const site = await ctx.prisma.site.create({
    data: {
      label: "Boutique du Centre",
      ligne1: "1 place du Centre",
      ligne2: "",
      codePostal: "73150",
      ville: "Val d'Isère",
      pays: "France",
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

/** Un pro actif au crédit accordé, et son acheteur. */
async function seedCreditedPro(
  key: string,
): Promise<{ readonly companyId: string; readonly userId: string }> {
  const user = await createUser(ctx.prisma, { auth0Sub: `auth0|${key}`, email: `${key}@r1.fr` });
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: ["monthly"] },
  });
  await attachTo(ctx.prisma, user.id, company.id);
  return { companyId: company.id, userId: user.id };
}

interface Window {
  readonly start: string | null;
  readonly end: string;
}

/** La saisie du commercial : sur la vitrine, aujourd'hui, au point, à une heure dite. */
function orderBody(
  pro: { readonly companyId: string; readonly userId: string },
  window: Window,
  quantity = 3,
): Record<string, unknown> {
  return {
    companyId: pro.companyId,
    buyerUserId: pro.userId,
    settlement: "account",
    supply: "shelf",
    requestedDeliveryDate: day,
    fulfillmentMethod: "pickup",
    pickupAddressId: siteId,
    requestedWindow: window,
    lines: [{ sku: CROISSANT, quantity }],
  };
}

function placing(body: Record<string, unknown>): request.Test {
  return staff().post("/admin/orders").set(INTENT_KEY, freshIntent()).send(body);
}

async function croissantsLeft(): Promise<number | undefined> {
  const lines = await ctx.app.get(DayShelfStock).at(siteId, day);
  return lines.find((line) => line.sku === CROISSANT)?.estimatedStock;
}

describe("« Retrait boutique sur stock » — la saisie du commercial (R1)", () => {
  it("passe pour 16 h, réglage « jour même » coupé, et prend sa part sur la vitrine", async () => {
    const pro = await seedCreditedPro("pro-16h");

    const response = await placing(orderBody(pro, { start: "16:00", end: "17:00" })).expect(201);
    const { id } = jsonBody<{ readonly id: string }>(response);

    expect(
      await ctx.prisma.order.findUniqueOrThrow({
        where: { id },
        select: { supply: true, entryShortcut: true, entryOrigin: true, status: true },
      }),
    ).toEqual({
      supply: "shelf",
      entryShortcut: null,
      entryOrigin: "commercial",
      status: "placed",
    });
    expect(await croissantsLeft()).toBe(RECEIVED - 3);
  });

  it("accepte « à partir de 16 h » : la fenêtre va jusqu'à la fermeture du point", async () => {
    const pro = await seedCreditedPro("pro-a-partir");

    const response = await placing(orderBody(pro, { start: "16:00", end: "19:00" })).expect(201);
    const { id } = jsonBody<{ readonly id: string }>(response);

    const order = await ctx.prisma.order.findUniqueOrThrow({
      where: { id },
      select: { fulfillment: true },
    });
    expect(order.fulfillment).toMatchObject({
      window: { value: { start: "16:00", end: "19:00" } },
    });
  });

  it("accepte un créneau en cours : le client arrive dans le quart d'heure", async () => {
    const pro = await seedCreditedPro("pro-en-cours");

    await placing(orderBody(pro, { start: "11:30", end: "12:30" })).expect(201);
  });

  it("entre dans la file du comptoir prête dès sa saisie, marquée prise en vitrine", async () => {
    const pro = await seedCreditedPro("pro-file");
    const { id } = jsonBody<{ readonly id: string }>(
      await placing(orderBody(pro, { start: "16:00", end: "17:00" })).expect(201),
    );

    const queue = jsonBody<HandoverQueueView>(
      await staff().get("/admin/handover/file").query({ jour: day }).expect(200),
    );
    const line = queue.entries.find((entry) => entry.orderId === id);

    // Ni fournil ni colisage : la boutique la prépare, d'office à la saisie.
    expect(line).toMatchObject({ siteId, state: "ready", fromShelf: true });
    expect(line?.readyAt).toBe(line?.placedAt);
  });

  it("refuse un créneau déjà fini, en nommant sa fin, sans rien prendre", async () => {
    const pro = await seedCreditedPro("pro-trop-tard");

    const refused = await placing(orderBody(pro, { start: "09:00", end: "10:00" })).expect(409);

    expect(jsonBody<{ code: string }>(refused).code).toBe("orders.shelf.slot_past");
    expect(jsonBody<{ message: string }>(refused).message).toContain("10:00");
    expect(await croissantsLeft()).toBe(RECEIVED);
  });

  it("le dit à l'estimation, avec le même code", async () => {
    const pro = await seedCreditedPro("pro-devis");

    const view = jsonBody<AdminOrderEstimateView>(
      await staff()
        .post("/admin/orders/estimate")
        .send(orderBody(pro, { start: "09:00", end: "10:00" }))
        .expect(200),
    );

    expect(view.refusal?.code).toBe("orders.shelf.slot_past");
  });

  it("refuse ce que la vitrine ne couvre pas", async () => {
    const pro = await seedCreditedPro("pro-trop");

    const refused = await placing(
      orderBody(pro, { start: "16:00", end: "17:00" }, RECEIVED + 1),
    ).expect(409);

    expect(jsonBody<{ code: string }>(refused).code).toBe("orders.shelf.stock_short");
  });

  it("passe au-delà du reste quand le point vend sans le stock reçu, et la saisie lit ce réglage", async () => {
    const pro = await seedCreditedPro("pro-sans-stock");
    await staff()
      .put(`/admin/counter-settings/${siteId}`)
      .send({ stockTracking: false, immediateWithoutStock: true })
      .expect(204);

    const read = await staff().get(`/admin/orders/shelf-stock/${siteId}`).expect(200);
    expect(jsonBody<{ immediateWithoutStock: boolean }>(read).immediateWithoutStock).toBe(true);

    await placing(orderBody(pro, { start: "16:00", end: "17:00" }, RECEIVED + 1)).expect(201);
  });

  it("refuse au-delà du reste quand le réglage du point est éteint", async () => {
    const pro = await seedCreditedPro("pro-reglage-eteint");
    await staff()
      .put(`/admin/counter-settings/${siteId}`)
      .send({ stockTracking: false, immediateWithoutStock: false })
      .expect(204);

    const refused = await placing(
      orderBody(pro, { start: "16:00", end: "17:00" }, RECEIVED + 1),
    ).expect(409);

    expect(jsonBody<{ code: string }>(refused).code).toBe("orders.shelf.stock_short");
  });
});
