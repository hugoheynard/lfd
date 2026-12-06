/**
 * E2E des **rattrapages de la comptabilité** — « Enregistrer le retrait »
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * Ce que seul le vrai Postgres prouve :
 * - une commande servie hier, que personne n'a constatée, enregistrée à une
 *   heure d'hier : le retrait est gravé à cette heure avec sa marque, le
 *   commerce la solde, et `received_on` est HIER — pas le jour du geste ;
 * - la trace `accounting_adjustment` s'écrit avec le retrait, une fois par
 *   intention, et la base refuse de la réécrire ;
 * - le dossier de facturation lit la marque « après coup » par le canal du
 *   retrait ;
 * - la cloche va à qui tient `b2b_accounting_adjustments:read`, à personne
 *   d'autre, et jamais au fil partagé ;
 * - seule la commande visée bouge ; un retrait déjà fait refuse, sans trace
 *   ni cloche ; le droit d'écriture est exigé.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import { addDays, instantToLocal, localToInstant, type CreatedIdResponse } from "@lfd/contracts";
import {
  type StaffNotificationsSummary,
  type UnconfirmedDeliveriesView,
} from "@lfd/backoffice-contracts";

import { OrderHandoverHistoryReader } from "../src/handover/channels/commerce/index.js";
import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  placedDaysAgo,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { pickupSite, placeOrder, type PlacedTestOrder } from "./order-factory.js";

const BASE = "/admin/accounting/adjustments";
const MINE = "/admin/me/notifications";
const SHARED = "/admin/notifications";

let ctx: E2eContext;
let sequence = 0;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const admin = () => ctx.asSub(E2E_STAFF_SUB);

/** Hier, au jour de Paris — le jour de service d'une commande servie. */
function yesterday(): string {
  return addDays(instantToLocal(new Date()).day, -1);
}

/** Un instant d'hier, à l'heure de Paris dite. */
function yesterdayAt(time: string): Date {
  const instant = localToInstant(yesterday(), time);
  if (instant === null) {
    throw new RangeError(`Instant introuvable : ${yesterday()} ${time}`);
  }
  return instant;
}

/**
 * Une commande au compte d'une société, passée il y a trois jours pour hier,
 * jamais retirée : un bon à constater.
 */
async function servedUnconfirmed(): Promise<PlacedTestOrder> {
  sequence += 1;
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const buyer = await createUser(ctx.prisma, { auth0Sub: `auth0|rattrapage-${String(sequence)}` });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  return placeOrder(ctx, {
    buyerUserId: buyer.id,
    companyId: company.id,
    settlement: "account",
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    placedAt: new Date(placedDaysAgo(3)),
    forDay: yesterday(),
  });
}

/** Une adresse dans la zone de livraison semée par {@link servedDelivery}. */
const DELIVERY_ADDRESS = {
  label: "",
  ligne1: "12 rue du Test",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

/**
 * Une commande au compte LIVRÉE, passée il y a trois jours pour hier, jamais
 * remise : son rattrapage est celui de l'arrêt de sa tournée, pas celui-ci.
 */
async function servedDelivery(): Promise<PlacedTestOrder> {
  sequence += 1;
  await ctx.prisma.deliveryZone.create({
    data: { postalPrefixes: ["73150"], label: "Val d'Isère", feeMode: "amount", feeValue: 750 },
  });
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const sub = `auth0|rattrapage-livraison-${String(sequence)}`;
  const buyer = await createUser(ctx.prisma, { auth0Sub: sub });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  // Un pro ne demande qu'une échéance inscrite sur l'adresse de son carnet.
  const booked = await ctx
    .asSub(sub)
    .post(`/companies/${company.id}/delivery-addresses`)
    .set(INTENT_KEY, freshIntent())
    .send({
      ...DELIVERY_ADDRESS,
      isDefault: true,
      specs: {
        signatureRequired: null,
        note: "",
        slotList: { mode: "everyday", slots: [] },
        deliveryContact: null,
        gps: null,
        windowMode: "deadline",
        deadlines: { mode: "everyday", times: ["10:00"] },
      },
    })
    .expect(201);
  return placeOrder(ctx, {
    buyerUserId: buyer.id,
    companyId: company.id,
    settlement: "account",
    window: { start: null, end: "10:00" },
    fulfillment: {
      method: "delivery",
      address: DELIVERY_ADDRESS,
      addressId: jsonBody<{ id: string }>(booked).id,
    },
    placedAt: new Date(placedDaysAgo(3)),
    forDay: yesterday(),
  });
}

function recordHandover(
  order: PlacedTestOrder,
  body: Record<string, unknown>,
  intent = freshIntent(),
  agent = admin(),
) {
  return agent.post(`${BASE}/orders/${order.id}/handover`).set(INTENT_KEY, intent).send(body);
}

async function unconfirmed(): Promise<readonly string[]> {
  const view = jsonBody<UnconfirmedDeliveriesView>(
    await admin().get(`${BASE}/unconfirmed-deliveries`).expect(200),
  );
  return view.orders.map((order) => order.orderId);
}

async function receivedOnOf(order: PlacedTestOrder): Promise<string | null> {
  const row = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    select: { receivedOn: true },
  });
  return row.receivedOn?.toISOString().slice(0, 10) ?? null;
}

describe("« Enregistrer le retrait » après coup", () => {
  it("🔴 enregistré à une heure d'hier : retrait gravé avec sa marque, `received_on` d'hier, trace écrite", async () => {
    const order = await servedUnconfirmed();
    const handedOverAt = yesterdayAt("15:00");
    expect(await unconfirmed()).toEqual([order.id]);

    const created = jsonBody<CreatedIdResponse>(
      await recordHandover(order, {
        reasonCode: "scan_missed",
        reason: "lecteur en panne",
        handedOverAt: handedOverAt.toISOString(),
      }).expect(201),
    );
    await ctx.drain();

    const handover = await ctx.prisma.orderHandover.findFirstOrThrow({
      where: { orderId: order.id },
    });
    expect(handover).toMatchObject({
      rank: 1,
      reference: order.orderNumber,
      handedOverAt,
      handedOverBy: E2E_STAFF_ID,
      handedOverVia: "manual",
      afterTheFactReason: "Scan raté — lecteur en panne",
      handedOverTimeKnown: true,
    });
    expect(handover.recordedAfterTheFactAt?.getTime()).toBeGreaterThan(handedOverAt.getTime());
    expect(
      await ctx.prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { status: true },
      }),
    ).toEqual({ status: "fulfilled" });
    expect(await receivedOnOf(order)).toBe(yesterday());
    expect(await unconfirmed()).toEqual([]);

    const traces = await ctx.prisma.accountingAdjustment.findMany();
    expect(traces).toEqual([
      expect.objectContaining({
        id: created.id,
        orderId: order.id,
        gesture: "handover_recorded",
        reasonCode: "scan_missed",
        reason: "Scan raté — lecteur en panne",
        staffUserId: E2E_STAFF_ID,
      }),
    ]);
    expect(traces[0]?.recordedAt.getTime()).toBe(handover.recordedAfterTheFactAt?.getTime());
  });

  it("sans heure : daté du jour prévu, « heure non connue », reçue le jour prévu", async () => {
    const order = await servedUnconfirmed();

    await recordHandover(order, { reasonCode: "not_recorded_in_staff_app" }).expect(201);
    await ctx.drain();

    const handover = await ctx.prisma.orderHandover.findFirstOrThrow({
      where: { orderId: order.id },
    });
    expect(handover.handedOverTimeKnown).toBe(false);
    expect(handover.handedOverAt).toEqual(yesterdayAt("00:00"));
    expect(await receivedOnOf(order)).toBe(yesterday());
    const trace = await ctx.prisma.accountingAdjustment.findFirstOrThrow({
      where: { orderId: order.id },
    });
    expect(trace.reason).toBe("Geste non réalisé sur l'application staff");
  });

  it("le dossier de facturation lit la marque « après coup » par le canal du retrait", async () => {
    const order = await servedUnconfirmed();
    const handedOverAt = yesterdayAt("09:30");

    await recordHandover(order, {
      reasonCode: "driver_offline",
      reason: "",
      handedOverAt: handedOverAt.toISOString(),
    }).expect(201);
    await ctx.drain();

    const facts = await ctx.app.get(OrderHandoverHistoryReader).ofOrders([order.id]);
    expect(facts.get(order.id)).toMatchObject({
      handedOverAt,
      via: "manual",
      atDoor: false,
      afterTheFact: { reason: "Livreur sans réseau", timeKnown: true },
    });
  });

  it("une fois par intention : le double clic rend le même rattrapage, la base refuse de réécrire la trace", async () => {
    const order = await servedUnconfirmed();
    const intent = freshIntent();
    const body = { reasonCode: "scan_missed", reason: "", handedOverAt: null };

    const first = jsonBody<CreatedIdResponse>(
      await recordHandover(order, body, intent).expect(201),
    );
    const second = jsonBody<CreatedIdResponse>(
      await recordHandover(order, body, intent).expect(201),
    );
    await ctx.drain();

    expect(second.id).toBe(first.id);
    expect(await ctx.prisma.accountingAdjustment.count()).toBe(1);
    await expect(
      ctx.prisma.accountingAdjustment.update({ where: { id: first.id }, data: { reason: "x" } }),
    ).rejects.toThrow(/ne se modifie ni ne s'efface/u);
  });

  it("refuse une commande déjà retirée, sans trace ni cloche", async () => {
    const order = await servedUnconfirmed();
    await admin().post(`/admin/handover/manual/${order.orderNumber}`).expect(201);
    await ctx.drain();

    const refusal = await recordHandover(order, { reasonCode: "scan_missed" }).expect(409);
    await ctx.drain();

    expect(JSON.stringify(refusal.body)).toMatch(/déjà été retirée/u);
    expect(await ctx.prisma.accountingAdjustment.count()).toBe(0);
    expect(
      await ctx.prisma.staffNotification.count({ where: { kind: "accounting.adjustment" } }),
    ).toBe(0);
  });

  it("refuse une heure dans le futur (400) et « Autre » sans texte (400), sans rien écrire", async () => {
    const order = await servedUnconfirmed();
    const future = new Date(Date.now() + 3_600_000).toISOString();

    await recordHandover(order, { reasonCode: "scan_missed", handedOverAt: future }).expect(400);
    await recordHandover(order, { reasonCode: "other", reason: "  " }).expect(400);

    expect(await ctx.prisma.orderHandover.count()).toBe(0);
    expect(await ctx.prisma.accountingAdjustment.count()).toBe(0);
  });

  it("🔴 une livraison jamais mise sur une tournée s'enregistre ici, au jour déclaré", async () => {
    const order = await servedDelivery();

    await recordHandover(order, {
      reasonCode: "not_recorded_in_staff_app",
      handedOverAt: yesterdayAt("09:00").toISOString(),
    }).expect(201);
    await ctx.drain();

    const handover = await ctx.prisma.orderHandover.findFirstOrThrow({
      where: { orderId: order.id },
    });
    expect(handover.handedOverAt).toEqual(yesterdayAt("09:00"));
    expect(await receivedOnOf(order)).toBe(yesterday());
    expect(await ctx.prisma.accountingAdjustment.count()).toBe(1);
  });

  it("les bons à constater disent qu'une livraison n'a jamais été sur une tournée", async () => {
    const order = await servedDelivery();

    const view = jsonBody<UnconfirmedDeliveriesView>(
      await admin().get("/admin/accounting/unconfirmed-deliveries").expect(200),
    );

    expect(view.orders.find((one) => one.orderId === order.id)).toMatchObject({
      fulfillmentMethod: "delivery",
      everOnRound: false,
    });
  });

  it("une commande inconnue est un 404", async () => {
    await admin()
      .post(`${BASE}/orders/inconnue/handover`)
      .set(INTENT_KEY, freshIntent())
      .send({ reasonCode: "scan_missed" })
      .expect(404);
  });
});

describe("le mur : la commande visée seule, et le droit des rattrapages", () => {
  it("🔴 seule la commande visée est retirée : celle d'une autre société reste à constater", async () => {
    const mine = await servedUnconfirmed();
    const other = await servedUnconfirmed();

    await recordHandover(mine, { reasonCode: "scan_missed" }).expect(201);
    await ctx.drain();

    expect(await unconfirmed()).toEqual([other.id]);
    expect(await ctx.prisma.orderHandover.count({ where: { orderId: other.id } })).toBe(0);
    expect(await receivedOnOf(other)).toBeNull();
  });

  it("🔴 la cloche va à qui tient la lecture des rattrapages, pas à la comptabilité seule, ni au fil partagé", async () => {
    for (const role of [
      {
        key: "rattrapages-lecture",
        label: "Rattrapages (lecture)",
        grants: [{ resource: "b2b_accounting_adjustments", action: "read" }],
      },
      {
        key: "compta-seule",
        label: "Comptabilité seule",
        grants: [{ resource: "b2b_accounting", action: "write" }],
      },
    ]) {
      await admin().post("/admin/staff-roles").send(role).expect(201);
    }
    const supervisor = await staffWithRole(ctx, "superviseur-rattrapages", "rattrapages-lecture");
    const accountant = await staffWithRole(ctx, "compta-sans-rattrapages", "compta-seule");
    const order = await servedUnconfirmed();
    const intent = freshIntent();

    await recordHandover(order, { reasonCode: "handed_without_counter" }, intent).expect(201);
    await ctx.drain();

    const seen = jsonBody<StaffNotificationsSummary>(await supervisor.agent.get(MINE).expect(200));
    expect(seen.notifications).toEqual([
      expect.objectContaining({
        kind: "accounting.adjustment",
        link: `/commandes/${order.id}`,
        subject: `Rattrapage : retrait de ${order.orderNumber} enregistré après coup`,
      }),
    ]);
    expect(seen.notifications[0]?.body).toMatch(/Motif : Remis sans passer au comptoir\./u);
    expect(
      jsonBody<StaffNotificationsSummary>(await accountant.agent.get(MINE).expect(200)),
    ).toEqual({ unread: 0, notifications: [] });
    expect(jsonBody<StaffNotificationsSummary>(await admin().get(SHARED).expect(200))).toEqual({
      unread: 0,
      notifications: [],
    });
    const rows = await ctx.prisma.staffNotification.findMany({
      select: { audience: true, idempotencyKey: true },
    });
    expect(rows).toEqual([
      {
        audience: "b2b_accounting_adjustments:read",
        idempotencyKey: `accounting.adjustment:${E2E_STAFF_ID}:${intent}`,
      },
    ]);

    // La lecture seule voit la page, mais n'enregistre pas ; la comptabilité seule ne voit rien.
    await supervisor.agent.get(`${BASE}/unconfirmed-deliveries`).expect(200);
    await recordHandover(
      order,
      { reasonCode: "scan_missed" },
      freshIntent(),
      supervisor.agent,
    ).expect(403);
    await accountant.agent.get(`${BASE}/unconfirmed-deliveries`).expect(403);
  });
});
