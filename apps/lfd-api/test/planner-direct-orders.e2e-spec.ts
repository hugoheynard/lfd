/**
 * E2E — **les commandes directes au planificateur** (décidé par Hugo le
 * 2026-12-06 ; `documentation/commandes/planificateur/plan-planificateur-de-commandes.md`).
 *
 * Ce que seul le vrai Postgres prouve : la lecture du commerce
 * (`PrismaCompanyDirectOrders`) est murée par la société, bornée aux sept
 * jours de la période, écarte la commande issue d'une colonne (elle se lit
 * par sa colonne) et l'annulée.
 *
 * L'horloge est doublée ; chaque jour se dit relativement à aujourd'hui.
 */
import { WORKSPACE_HEADER, localToInstant } from "@lfd/contracts";
import { type PlannedColumnOpened, type PlannerView } from "@lfd/shop-contracts";

import type { PlannerSweepReport } from "../src/recurring/planned/application/commands/sweep-planned-columns.command.js";
import {
  CompanyStatus,
  CustomerRole,
  OrderStatus,
} from "../src/platform/database/client/client.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { openFeature } from "./feature-access-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { pickupSite, placeOrder } from "./order-factory.js";
import { publishSalesTerms } from "./recurring-scene.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const PRO_A = "auth0|planner-direct-a";
const PRO_B = "auth0|planner-direct-b";
/** Le départ de la période : après-demain ; elle court sept jours. */
const FROM = serviceDay(2);
const clock = new FixedClock(new Date());

let ctx: E2eContext;
let pickupId = "";
const members = new Map<string, { readonly userId: string; readonly companyId: string }>();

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
  clock.set(new Date());
  members.clear();
  pickupId = await pickupSite(ctx.prisma);
  for (const sub of [PRO_A, PRO_B]) {
    const user = await createUser(ctx.prisma, { auth0Sub: sub });
    const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
    await ctx.prisma.company.update({
      where: { id: company.id },
      data: { grantedTerms: ["monthly"] },
    });
    await attachTo(ctx.prisma, user.id, company.id, CustomerRole.owner);
    members.set(sub, { userId: user.id, companyId: company.id });
  }
  // La règle générale : la veille à midi.
  await ctx.prisma.orderCutoff.create({
    data: { pickupAddressId: null, weekday: null, daysBefore: 1, time: "12:00", graceMinutes: 0 },
  });
  await openFeature(ctx, "orderPlanner");
});

function member(sub: string): { readonly userId: string; readonly companyId: string } {
  const found = members.get(sub);
  if (found === undefined) {
    throw new TypeError(`${sub} n'est pas semé`);
  }
  return found;
}

/** Une commande passée en boutique par `sub`, pour sa société, ce jour-là. */
function shopOrder(sub: string, day: string) {
  const { userId, companyId } = member(sub);
  return placeOrder(ctx, {
    buyerUserId: userId,
    companyId,
    fulfillment: { method: "pickup", pickupSiteId: pickupId },
    forDay: day,
    settlement: "account",
  });
}

async function plannerOf(sub: string): Promise<PlannerView> {
  const response = await ctx
    .asSub(sub)
    .get(`/planner?from=${FROM}`)
    .set(WORKSPACE_HEADER, member(sub).companyId)
    .expect(200);
  return jsonBody<PlannerView>(response);
}

/** Une colonne de `day` convertie en commande par le balayage, la veille à 11 h 50. */
async function convertedColumn(sub: string, day: string): Promise<string> {
  // La passation d'une colonne porte les CGV publiées ; une commande de la
  // boutique semée ici n'en accepte aucune, d'où leur publication tardive.
  await publishSalesTerms(ctx);
  const { companyId } = member(sub);
  const routing = {
    method: "pickup",
    deliveryAddress: null,
    pickupAddressId: pickupId,
    window: { start: "07:00", end: "08:00" },
  };
  const opened = await ctx
    .asSub(sub)
    .post("/planner/columns")
    .set(WORKSPACE_HEADER, companyId)
    .set(INTENT_KEY, freshIntent())
    .send({ day, routing })
    .expect(200);
  const { id, version } = jsonBody<PlannedColumnOpened>(opened);
  await ctx
    .asSub(sub)
    .put(`/planner/columns/${id}`)
    .set(WORKSPACE_HEADER, companyId)
    .send({ version, routing, lines: [{ sku: "VIE-001-1", quantity: 6 }] })
    .expect(200);
  const eve = new Date(`${day}T00:00:00.000Z`);
  eve.setUTCDate(eve.getUTCDate() - 1);
  const at = localToInstant(eve.toISOString().slice(0, 10), "11:50");
  if (at === null) {
    throw new TypeError("11 h 50 n'existe pas à Paris ce jour-là");
  }
  clock.set(at);
  const report = await ctx
    .http()
    .post("/admin/planner/sweep")
    .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
    .expect(200);
  expect(jsonBody<PlannerSweepReport>(report)).toMatchObject({ placed: 1 });
  clock.set(new Date());
  return id;
}

describe("planner — les commandes directes", () => {
  it("sert une commande de la boutique, origine `direct`, et affiche son jour", async () => {
    const day = serviceDay(4);
    const order = await shopOrder(PRO_A, day);
    const view = await plannerOf(PRO_A);
    expect(view.to).toBe(serviceDay(8));
    expect(view.directOrdersUnavailable).toBe(false);
    expect(view.directOrders).toEqual([
      {
        origin: "direct",
        id: order.id,
        orderNumber: order.orderNumber,
        day,
        routing: {
          method: "pickup",
          deliveryAddress: null,
          pickupAddressId: pickupId,
          window: { start: "07:00", end: "08:00" },
        },
        lines: [{ sku: "VIE-001-1", quantity: 3 }],
        status: expect.any(String) as unknown,
      },
    ]);
    expect(view.shownDays).toContain(day);
  });

  it("borne la période à sept jours : le huitième n'est pas servi", async () => {
    await shopOrder(PRO_A, serviceDay(8));
    await shopOrder(PRO_A, serviceDay(9));
    const view = await plannerOf(PRO_A);
    expect(view.directOrders.map((order) => order.day)).toEqual([serviceDay(8)]);
  });

  it("n'affiche pas une annulée", async () => {
    const order = await shopOrder(PRO_A, serviceDay(4));
    // Écriture brute justifiée : l'annulation a son propre geste et ses suites ;
    // seule compte ici une commande au statut `cancelled`.
    await ctx.prisma.order.update({
      where: { id: order.id },
      data: { status: OrderStatus.cancelled },
    });
    expect((await plannerOf(PRO_A)).directOrders).toEqual([]);
  });

  it("une commande issue d'une colonne n'apparaît qu'une fois, par sa colonne", async () => {
    const day = serviceDay(4);
    const columnId = await convertedColumn(PRO_A, day);
    const view = await plannerOf(PRO_A);
    expect(view.directOrders).toEqual([]);
    expect(view.days.flatMap((d) => d.columns)).toEqual([
      expect.objectContaining({ id: columnId, origin: "planned", status: "placed" }),
    ]);
  });

  it("le mur : A ne voit pas les commandes directes de B", async () => {
    const day = serviceDay(4);
    const ofB = await shopOrder(PRO_B, day);
    expect((await plannerOf(PRO_A)).directOrders).toEqual([]);
    expect((await plannerOf(PRO_B)).directOrders.map((order) => order.id)).toEqual([ofB.id]);
  });
});
