/**
 * E2E du **départ d'une livraison sur stock** (plan
 * `documentation/commandes/passation/plan-livraison-du-jour-sur-stock.md`,
 * § 4.3, § 4.5, lot D3).
 *
 * Une commande prise sur la vitrine ne passe ni au fournil ni au colisage :
 * elle n'a jamais de bac, et le livreur la jette dans le camion. Ce que seul
 * le vrai SQL prouve : le commerce la reconnaît (`supply = shelf`) par le
 * lecteur que la livraison déclare, « Partir » la tient pour chargée, l'écran
 * de chargement et « à répartir » la marquent « en vrac » — et une commande
 * fabriquée sans bac reste refusée à côté d'elle.
 *
 * Deux frontières doublées : la signature du jeton et la passerelle Stripe.
 */
import type { DeliveryLoadingDayView } from "@lfd/backoffice-contracts";
import { instantToLocal, localToInstant } from "@lfd/contracts";
import type { Response } from "supertest";

import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { CompanyStatus } from "../src/platform/database/client/client.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { depart, loadingOf, LOADING } from "./delivery-loading-scene.js";
import {
  ADMIN_VERIFIER_OVERRIDE,
  addVehicle,
  admin,
  assign,
  dayView,
  forgetCustomer,
  openRound,
  seedDelivery,
} from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { cardGatewayDouble } from "./order-factory.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { switchResupplyOn } from "./resupply-switch.js";

const fakeGateway = cardGatewayDouble("pi_shelf_delivery_departure");

const CROISSANT = "VIE-001-1";
const RECEIVED = 10;
const DELIVERED = 3;
/** L'échéance de l'adresse : une heure limite à venir à l'heure figée de midi. */
const DEADLINE = "17:00";
const DAY_MS = 24 * 60 * 60 * 1000;
/** Une livraison fabriquée se commande trois jours plus tôt. */
const LEAD_DAYS = 3;

/** Une heure d'aujourd'hui à Paris. */
function todayAt(time: string): Date {
  return localToInstant(instantToLocal(new Date()).day, time) ?? new Date();
}

const clock = new FixedClock(todayAt("12:00"));
let ctx: E2eContext;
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
  forgetCustomer();
  await switchResupplyOn(ctx);
  clock.set(todayAt("12:00"));
  day = instantToLocal(clock.now()).day;
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);

const ADDRESS = {
  label: "Restaurant",
  ligne1: "2 rue Neuve",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

/** Le dépôt, point de départ des tournées, dix croissants reçus aujourd'hui. */
async function seedDepot(): Promise<void> {
  const site = await ctx.prisma.site.create({
    data: {
      label: "Dépôt du Centre",
      ligne1: "1 place du Centre",
      ligne2: "",
      codePostal: "73150",
      ville: "Val d'Isère",
      pays: "France",
      deliveryDeparture: true,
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
}

/** Un pro au crédit accordé, son acheteur, et une adresse au carnet par sa route. */
async function seedPro(): Promise<{ companyId: string; userId: string; addressId: string }> {
  const user = await createUser(ctx.prisma, { auth0Sub: "auth0|vrac", email: "vrac@d3.fr" });
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: ["monthly"] },
  });
  await attachTo(ctx.prisma, user.id, company.id);
  const booked = await staff()
    .post(`/admin/companies/${company.id}/delivery-addresses`)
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
        deadlines: { mode: "everyday", times: [DEADLINE] },
      },
    })
    .expect(201);
  return { companyId: company.id, userId: user.id, addressId: jsonBody<{ id: string }>(booked).id };
}

/** La livraison sur stock, saisie par le commercial ; rend son id et son numéro. */
async function placeShelfDelivery(): Promise<{ id: string; reference: string }> {
  await seedDepot();
  const pro = await seedPro();
  const placed = await staff()
    .post("/admin/orders")
    .set(INTENT_KEY, freshIntent())
    .send({
      companyId: pro.companyId,
      buyerUserId: pro.userId,
      settlement: "account",
      supply: "shelf",
      requestedDeliveryDate: day,
      lines: [{ sku: CROISSANT, quantity: DELIVERED }],
      fulfillmentMethod: "delivery",
      pickupAddressId: null,
      requestedWindow: { start: null, end: DEADLINE },
      deliveryAddressId: pro.addressId,
      deliveryAddress: ADDRESS,
    })
    .expect(201);
  const { id } = jsonBody<{ readonly id: string }>(placed);
  const { orderNumber } = await ctx.prisma.order.findUniqueOrThrow({
    where: { id },
    select: { orderNumber: true },
  });
  return { id, reference: orderNumber };
}

function messageOf(response: Response): string {
  return jsonBody<{ message: string }>(response).message;
}

describe("Livraison sur stock — « Partir » en vrac (D3)", () => {
  it("une tournée avec un arrêt sur stock, sans bac, part : l'arrêt est chargé, en vrac", async () => {
    await ctx.prisma.deliveryZone.create({
      data: { postalPrefixes: ["73150"], label: "Val d'Isère", feeMode: "amount", feeValue: 0 },
    });
    const order = await placeShelfDelivery();

    expect((await dayView(ctx, day)).unassigned).toEqual([
      { orderId: order.id, reference: order.reference, loose: true },
    ]);

    const roundId = await openRound(ctx, day, await addVehicle(ctx, "Kangoo"));
    await assign(ctx, day, roundId, order.id);

    const loading = await loadingOf(ctx, roundId);
    expect(loading.stops).toEqual([
      expect.objectContaining({ orderId: order.id, state: "loaded", bins: [], loose: true }),
    ]);
    const { rounds } = jsonBody<DeliveryLoadingDayView>(
      await admin(ctx).get(`${LOADING}/loading?day=${day}`).expect(200),
    );
    expect(rounds[0]?.loadedStops).toBe(1);

    expect((await depart(ctx, roundId)).status).toBe(204);
    expect(
      (await ctx.prisma.deliveryRound.findUniqueOrThrow({ where: { id: roundId } })).departedAt,
    ).not.toBeNull();
  });

  it("une commande fabriquée sans bac reste refusée, nommée seule, à côté d'un arrêt en vrac", async () => {
    // La livraison fabriquée se commande d'avance — le jour même n'est pas
    // ouvert — et sème la zone de Val-d'Isère avec son client.
    clock.set(new Date(clock.now().getTime() - LEAD_DAYS * DAY_MS));
    const made = await seedDelivery(ctx, day);
    clock.set(todayAt("12:00"));
    const shelf = await placeShelfDelivery();
    const roundId = await openRound(ctx, day, await addVehicle(ctx, "Kangoo"));
    await assign(ctx, day, roundId, shelf.id);
    await assign(ctx, day, roundId, made.id);

    const refused = await depart(ctx, roundId);

    expect(refused.status).toBe(409);
    expect(messageOf(refused)).toContain(`sans bac déclaré : ${made.reference}`);
    expect(messageOf(refused)).not.toContain(shelf.reference);
    expect((await dayView(ctx, day)).rounds[0]?.departedAt).toBeNull();
  });
});
