/**
 * 🔴 **Le devis d'un particulier = la commande qu'il annonce**, quand l'équipe la
 * saisit (`documentation/commandes/passation/plan-saisie-pro-et-particulier.md`, L0) —
 * la sœur de `staff-estimate-parity`, sur les deux routes du particulier.
 *
 * Chaque montant du devis est comparé aux COLONNES de la commande écrite, ce
 * qu'une caisse ou un rapport relira. Et le devis n'écrit rien.
 */
import type { AdminOrderEstimateView } from "@lfd/backoffice-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { poseSiteDiscount } from "./promotion-fixtures.js";

const COUNTER = "/admin/counter/particular-orders";
const OFFERED = "/admin/offered-orders/particular";
/** Deux taux et deux quantités : la forme qui casse une ventilation fausse. */
const LINES = [
  { sku: "VIE-001-1", quantity: 3 },
  { sku: "PAI-001-1", quantity: 2 },
];
const ZONE_FEE_CENTS = 2_000;

let ctx: E2eContext;
let siteId = "";
let buyerUserId = "";

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);

beforeEach(async () => {
  await ctx.reset();
  siteId = (
    await ctx.prisma.site.create({
      data: {
        label: "Boutique du Centre",
        ligne1: "1 place du Centre",
        ligne2: "",
        codePostal: "73150",
        ville: "Val d'Isère",
        pays: "France",
        isDefault: true,
        opening: { publicOpening: { start: "07:00", end: "19:00" }, proPickup: null },
      },
      select: { id: true },
    })
  ).id;
  await poseSiteDiscount(staff(), siteId, { b2c: { mode: "percent", value: 1_000 } });
  await ctx.prisma.deliveryZone.create({
    data: {
      postalPrefixes: ["73150"],
      label: "Val d'Isère",
      feeMode: "amount",
      feeValue: ZONE_FEE_CENTS,
    },
  });
  buyerUserId = (await createUser(ctx.prisma, { auth0Sub: "auth0|parite-particulier" })).id;
});

function pickup(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    buyerUserId,
    requestedDeliveryDate: serviceDay(),
    fulfillmentMethod: "pickup",
    pickupAddressId: siteId,
    requestedWindow: { start: "07:00", end: "08:00" },
    note: "",
    lines: LINES,
    ...over,
  };
}

/** Déjà réglée en boutique : elle se livre, à une adresse dictée. */
function delivered(over: Record<string, unknown> = {}): Record<string, unknown> {
  return pickup({
    settlement: { venue: "shop_till_prepaid" },
    fulfillmentMethod: "delivery",
    pickupAddressId: null,
    deliveryAddress: {
      label: "",
      ligne1: "12 rue du Test",
      ligne2: "",
      codePostal: "73150",
      ville: "Val d'Isère",
      pays: "France",
    },
    requestedWindow: { start: "09:00", end: "10:00" },
    ...over,
  });
}

/** Le devis puis la passation du même corps, chaque montant comparé aux colonnes. */
async function expectParity(
  route: string,
  body: Record<string, unknown>,
): Promise<AdminOrderEstimateView> {
  const view = jsonBody<AdminOrderEstimateView>(
    await staff().post(`${route}/estimate`).send(body).expect(200),
  );
  expect(view.refusal).toBeNull();
  expect(await ctx.prisma.order.count()).toBe(0);

  const amounts = view.amounts;
  const placed = await staff()
    .post(route)
    .set(INTENT_KEY, freshIntent())
    .send({ ...body, expectedTotalCents: amounts?.totalCents });
  expect({ status: placed.status, body: placed.status === 201 ? null : placed.text }).toEqual({
    status: 201,
    body: null,
  });
  const order = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: jsonBody<{ id: string }>(placed).id },
    select: {
      subtotalCents: true,
      discountCents: true,
      deliveryFeeCents: true,
      lateFeeCents: true,
      vatCents: true,
      totalCents: true,
      offeredTotalCents: true,
      lines: { select: { sku: true, lineTotalCents: true }, orderBy: { sku: "asc" } },
    },
  });
  expect({
    subtotalCents: amounts?.subtotalCents,
    discountCents: amounts?.discountCents,
    deliveryFeeCents: amounts?.deliveryFeeCents,
    lateFeeCents: amounts?.lateFeeCents,
    vatCents: amounts?.vatCents,
    totalCents: amounts?.totalCents,
    offeredTotalCents: amounts?.offeredTotalCents ?? null,
    lines: [...(amounts?.lines ?? [])]
      .map((line) => ({ sku: line.sku, lineTotalCents: line.lineTotalCents }))
      .sort((a, b) => a.sku.localeCompare(b.sku)),
  }).toEqual(order);
  return view;
}

describe("le devis d'un particulier et la commande passée", () => {
  it("🔴 s'accordent au centime en RETRAIT, remise publique comprise", async () => {
    const view = await expectParity(COUNTER, pickup());
    expect(view.amounts?.discountCents).toBeGreaterThan(0);
  });

  it("🔴 s'accordent au centime en LIVRAISON, frais de la zone compris", async () => {
    const view = await expectParity(COUNTER, delivered());
    expect(view.amounts?.deliveryFeeCents).toBe(ZONE_FEE_CENTS);
  });

  it("🔴 s'accordent au centime en LIVRAISON OFFERTE : aucun frais", async () => {
    const view = await expectParity(COUNTER, delivered({ offerDelivery: true }));
    expect(view.amounts?.deliveryFeeCents).toBe(0);
  });

  it("🔴 s'accordent sur une commande OFFERTE : zéro, et la même valeur offerte", async () => {
    const view = await expectParity(
      OFFERED,
      pickup({ offer: { nature: "tasting", note: "Salon", notifyCustomer: false } }),
    );
    expect(view.amounts?.totalCents).toBe(0);
    expect(view.amounts?.offeredTotalCents).toBeGreaterThan(0);
  });

  it("un total vu périmé refuse la passation, sans rien écrire", async () => {
    const response = await staff()
      .post(COUNTER)
      .set(INTENT_KEY, freshIntent())
      .send({ ...pickup(), expectedTotalCents: 1 })
      .expect(409);
    expect(JSON.stringify(response.body)).toContain("orders.total_changed");
    expect(await ctx.prisma.order.count()).toBe(0);
  });
});
