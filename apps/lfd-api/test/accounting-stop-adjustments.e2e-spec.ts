/**
 * E2E des **rattrapages de la comptabilité** — « Constater l'arrêt »
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * Ce que seul le vrai Postgres prouve :
 * - une tournée partie HIER, rentrée aujourd'hui par le staff, un arrêt resté
 *   ouvert : constaté « remis » sans heure, l'arrêt se clôt, la commande est
 *   remise à l'instant du DÉPART, et `received_on` sort égal au jour de la
 *   tournée par la règle ordinaire — pas au jour du geste ;
 * - « déjà remise » après un retrait au comptoir : l'arrêt se clôt, aucun
 *   second retrait n'est gravé ;
 * - « rapportée » : l'arrêt se clôt, la garde revient au retrait (le fait
 *   durable `delivery.orders_brought_back`, livré par la boîte d'envoi), et la
 *   décision « rapporter » rend la commande « à répartir » à la composition ;
 * - « commande annulée » : l'arrêt d'une commande annulée se clôt ; refusée
 *   pour une commande qui ne l'est pas ;
 * - une tournée jamais partie refuse, sans trace ni cloche ;
 * - la trace `accounting_adjustment` dit l'issue, la cloche la dit à qui tient
 *   `b2b_accounting_adjustments:read`, et le droit d'écriture est exigé.
 *
 * Doublées : la signature du jeton (le jeton EST le `sub`), et l'horloge,
 * épinglée hier matin pour composer et faire partir la tournée — un départ
 * ne se date pas autrement.
 */
import {
  addDays,
  instantToLocal,
  localToInstant,
  type CreatedIdResponse,
  type OpenStopsView,
} from "@lfd/contracts";
import { type StaffNotificationsSummary } from "@lfd/backoffice-contracts";

import { OrderHandoverHistoryReader } from "../src/handover/channels/commerce/index.js";
import type { Instant } from "../src/platform/context/request-context.js";
import { Clock } from "../src/platform/time/clock.js";
import { SystemClock } from "../src/platform/time/system-clock.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { declareBins, depart, loadBin } from "./delivery-loading-scene.js";
import {
  addVehicle,
  ADMIN_VERIFIER_OVERRIDE,
  assign,
  dayView,
  forgetCustomer,
  openRound,
  ROUNDS,
  seedDelivery,
} from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const BASE = "/admin/accounting/adjustments";
const MINE = "/admin/me/notifications";

/**
 * L'horloge du serveur, épinglée le temps de faire partir la tournée : un
 * départ se date à l'horloge, et une tournée d'hier part hier. Hors de cet
 * intervalle, celle du contexte de requête — la passation antidatée en a
 * besoin pour juger son jour demandé à son propre instant.
 */
class PinnableClock extends SystemClock {
  pinned: Instant | null = null;

  override now(): Instant {
    return this.pinned ?? super.now();
  }
}

const clock = new PinnableClock();
let ctx: E2eContext;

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
  forgetCustomer();
  clock.pinned = null;
});

const admin = () => ctx.asSub(E2E_STAFF_SUB);

/** Hier, au jour de Paris — le jour de la tournée. */
function yesterday(): string {
  return addDays(instantToLocal(new Date()).day, -1);
}

/** Hier à 7 h, heure de Paris : le départ de la tournée. */
function yesterdayMorning(): Date {
  const instant = localToInstant(yesterday(), "07:00");
  if (instant === null) {
    throw new RangeError(`Instant introuvable : ${yesterday()} 07:00`);
  }
  return instant;
}

interface OpenStopScene {
  readonly roundId: string;
  readonly stopId: string;
  readonly orderId: string;
  readonly orderNumber: string;
}

/**
 * Une livraison d'hier, passée quatre jours plus tôt, puis composée, chargée
 * et partie hier matin ; enfin déclarée rentrée aujourd'hui par le staff —
 * l'arrêt reste ouvert. `departed: false` : la tournée reste au dépôt.
 */
async function openStop(options: { readonly departed?: boolean } = {}): Promise<OpenStopScene> {
  const order = await seedDelivery(ctx, yesterday());
  clock.pinned = yesterdayMorning();
  const roundId = await openRound(ctx, yesterday(), await addVehicle(ctx, "Kangoo"));
  const stopId = await assign(ctx, yesterday(), roundId, order.id);
  const [binId] = await declareBins(ctx, order.id, 1);
  await loadBin(ctx, roundId, { binId: binId ?? "" }).expect(204);
  const departed = options.departed !== false;
  if (departed) {
    expect((await depart(ctx, roundId)).status).toBe(204);
  }
  clock.pinned = null;
  if (departed) {
    await admin().post(`${ROUNDS}/${roundId}/return`).expect(204);
  }
  await ctx.drain();
  return { roundId, stopId, orderId: order.id, orderNumber: order.reference };
}

function resolve(
  stopId: string,
  body: Record<string, unknown>,
  intent = freshIntent(),
  agent = admin(),
) {
  return agent.post(`${BASE}/stops/${stopId}`).set(INTENT_KEY, intent).send(body);
}

async function openStops(agent = admin()): Promise<OpenStopsView> {
  return jsonBody<OpenStopsView>(await agent.get(`${BASE}/open-stops`).expect(200));
}

async function closedAtOf(stopId: string): Promise<Date | null> {
  const stop = await ctx.prisma.deliveryRoundStop.findUniqueOrThrow({ where: { id: stopId } });
  return stop.closedAt;
}

async function receivedOnOf(orderId: string): Promise<string | null> {
  const row = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { receivedOn: true },
  });
  return row.receivedOn?.toISOString().slice(0, 10) ?? null;
}

describe("« Constater l'arrêt » d'une tournée partie puis rentrée", () => {
  it("🔴 remis, sans heure : arrêt clos, commande remise au DÉPART, `received_on` = jour de la tournée, frise « après coup »", async () => {
    const scene = await openStop();
    const listed = await openStops();
    expect(listed).toMatchObject({ total: 1, page: 1 });
    expect(listed.stops).toEqual([
      expect.objectContaining({
        stopId: scene.stopId,
        roundId: scene.roundId,
        serviceDay: yesterday(),
        orderId: scene.orderId,
        orderNumber: scene.orderNumber,
        address: "12 rue du Test, 73150 Val d'Isère",
        orderState: "open",
      }),
    ]);
    expect(listed.stops[0]?.returnedAt).not.toBeNull();

    // La recherche de client passe au serveur, sur le nom figé au départ, avant la pagination.
    const label = listed.stops[0]?.customerLabel ?? "";
    expect(label).not.toBe("");
    const found = jsonBody<OpenStopsView>(
      await admin()
        .get(`${BASE}/open-stops?q=${encodeURIComponent(label.slice(0, 4).toUpperCase())}`)
        .expect(200),
    );
    expect(found.total).toBe(1);
    const none = jsonBody<OpenStopsView>(
      await admin().get(`${BASE}/open-stops?q=zzzzzz`).expect(200),
    );
    expect(none).toMatchObject({ total: 0, stops: [] });

    const created = jsonBody<CreatedIdResponse>(
      await resolve(scene.stopId, {
        outcome: "handed_over",
        reasonCode: "scan_missed",
        reason: "téléphone déchargé",
      }).expect(201),
    );
    await ctx.drain();

    const round = await ctx.prisma.deliveryRound.findUniqueOrThrow({
      where: { id: scene.roundId },
    });
    expect(round.departedAt).toEqual(yesterdayMorning());
    expect(round.returnedAt).not.toBeNull();
    expect(await closedAtOf(scene.stopId)).not.toBeNull();
    const handover = await ctx.prisma.orderHandover.findFirstOrThrow({
      where: { orderId: scene.orderId },
    });
    expect(handover).toMatchObject({
      rank: 1,
      reference: scene.orderNumber,
      handedOverAt: yesterdayMorning(),
      handedOverBy: E2E_STAFF_ID,
      handedOverVia: "manual",
      afterTheFactReason: "Scan raté — téléphone déchargé",
      handedOverTimeKnown: false,
    });
    expect(handover.recordedAfterTheFactAt?.getTime()).toBeGreaterThan(
      handover.handedOverAt.getTime(),
    );
    expect(
      await ctx.prisma.order.findUniqueOrThrow({
        where: { id: scene.orderId },
        select: { status: true },
      }),
    ).toEqual({ status: "fulfilled" });
    // La règle ordinaire, sans preuve de porte : le jour de Paris de la remise.
    expect(await receivedOnOf(scene.orderId)).toBe(yesterday());

    const facts = await ctx.app.get(OrderHandoverHistoryReader).ofOrders([scene.orderId]);
    expect(facts.get(scene.orderId)).toMatchObject({
      handedOverAt: yesterdayMorning(),
      via: "manual",
      atDoor: false,
      afterTheFact: { reason: "Scan raté — téléphone déchargé", timeKnown: false },
    });

    expect(await ctx.prisma.accountingAdjustment.findMany()).toEqual([
      expect.objectContaining({
        id: created.id,
        orderId: scene.orderId,
        gesture: "stop_handed_over",
        reasonCode: "scan_missed",
        reason: "Scan raté — téléphone déchargé",
        staffUserId: E2E_STAFF_ID,
      }),
    ]);
    expect((await openStops()).stops).toEqual([]);
  });

  it("🔴 déjà remise au comptoir : l'arrêt se clôt, aucun second retrait n'est gravé", async () => {
    const scene = await openStop();
    await admin().post(`/admin/handover/manual/${scene.orderNumber}`).expect(201);
    await ctx.drain();
    expect((await openStops()).stops[0]?.orderState).toBe("handed_over");

    await resolve(scene.stopId, {
      outcome: "already_handed_over",
      reasonCode: "handed_without_counter",
    }).expect(201);
    await ctx.drain();

    expect(await closedAtOf(scene.stopId)).not.toBeNull();
    expect(await ctx.prisma.orderHandover.count({ where: { orderId: scene.orderId } })).toBe(1);
    expect(
      await ctx.prisma.accountingAdjustment.findMany({ select: { gesture: true, orderId: true } }),
    ).toEqual([{ gesture: "stop_already_handed_over", orderId: scene.orderId }]);
  });

  it("🔴 rapportée : l'arrêt se clôt, la garde revient au retrait, rien n'est remis", async () => {
    const scene = await openStop();
    const before = await ctx.prisma.orderDeparture.findUniqueOrThrow({
      where: { orderId_rank: { orderId: scene.orderId, rank: 1 } },
    });
    expect(before.returnedAt).toBeNull();

    await resolve(scene.stopId, { outcome: "brought_back", reasonCode: "driver_offline" }).expect(
      201,
    );
    await ctx.drain();

    expect(await closedAtOf(scene.stopId)).not.toBeNull();
    const departure = await ctx.prisma.orderDeparture.findUniqueOrThrow({
      where: { orderId_rank: { orderId: scene.orderId, rank: 1 } },
    });
    expect(departure.returnedAt).not.toBeNull();
    expect(await ctx.prisma.orderHandover.count({ where: { orderId: scene.orderId } })).toBe(0);
    expect(await receivedOnOf(scene.orderId)).toBeNull();
    expect(await ctx.prisma.accountingAdjustment.findMany({ select: { gesture: true } })).toEqual([
      { gesture: "stop_brought_back" },
    ]);

    // 🔴 Une seule source de vérité : la décision « rapporter » de l'arrêt, que
    // la composition lit — la commande est à replacer un autre jour.
    const decision = await ctx.prisma.deliveryStopDecision.findUniqueOrThrow({
      where: { stopId: scene.stopId },
    });
    expect(decision).toMatchObject({
      outcome: "bring_back",
      source: "adjustment",
      openedByIncidentId: null,
      decidedBy: E2E_STAFF_ID,
    });
    const composition = await dayView(ctx, serviceDay(1));
    expect(composition.unassigned).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          orderId: scene.orderId,
          broughtBackAt: decision.decidedAt?.toISOString(),
        }),
      ]),
    );
  });

  it("🔴 commande annulée au commerce : l'arrêt de la tournée rentrée se clôt, rien n'est remis", async () => {
    const scene = await openStop();
    // Aucune route n'annule une livraison partie : l'état se pose en base,
    // comme dans `delivery-doorstep.e2e-spec.ts`.
    await ctx.prisma.order.update({ where: { id: scene.orderId }, data: { status: "cancelled" } });
    expect((await openStops()).stops[0]?.orderState).toBe("cancelled");

    const refusal = await resolve(scene.stopId, {
      outcome: "brought_back",
      reasonCode: "other",
      reason: "annulée la veille",
    }).expect(409);
    expect(JSON.stringify(refusal.body)).toMatch(/Choisissez « commande annulée »/u);

    await resolve(scene.stopId, {
      outcome: "order_cancelled",
      reasonCode: "other",
      reason: "annulée la veille",
    }).expect(201);
    await ctx.drain();

    expect(await closedAtOf(scene.stopId)).not.toBeNull();
    expect(await ctx.prisma.orderHandover.count({ where: { orderId: scene.orderId } })).toBe(0);
    expect(
      await ctx.prisma.accountingAdjustment.findMany({ select: { gesture: true, orderId: true } }),
    ).toEqual([{ gesture: "stop_order_cancelled", orderId: scene.orderId }]);
  });

  it("« commande annulée » refuse une commande qui ne l'est pas (409), sans rien écrire", async () => {
    const scene = await openStop();

    const refusal = await resolve(scene.stopId, {
      outcome: "order_cancelled",
      reasonCode: "scan_missed",
    }).expect(409);

    expect(JSON.stringify(refusal.body)).toMatch(/n'est pas annulée/u);
    expect(await closedAtOf(scene.stopId)).toBeNull();
    expect(await ctx.prisma.accountingAdjustment.count()).toBe(0);
  });

  it("🔴 une livraison qui a été sur une tournée ne s'enregistre pas comme un retrait : par l'arrêt de sa tournée", async () => {
    const scene = await openStop();

    const refusal = await admin()
      .post(`${BASE}/orders/${scene.orderId}/handover`)
      .set(INTENT_KEY, freshIntent())
      .send({ reasonCode: "not_recorded_in_staff_app" })
      .expect(409);
    await ctx.drain();

    expect(JSON.stringify(refusal.body)).toContain("se rattrape par l'arrêt de sa tournée");
    expect(await ctx.prisma.orderHandover.count({ where: { orderId: scene.orderId } })).toBe(0);
  });

  it("refuse une tournée jamais partie (409, « retirez l'arrêt »), sans trace ni cloche", async () => {
    const scene = await openStop({ departed: false });

    const refusal = await resolve(scene.stopId, {
      outcome: "handed_over",
      reasonCode: "scan_missed",
    }).expect(409);
    await ctx.drain();

    expect(JSON.stringify(refusal.body)).toMatch(/n'est jamais partie/u);
    expect(await closedAtOf(scene.stopId)).toBeNull();
    expect(await ctx.prisma.orderHandover.count()).toBe(0);
    expect(await ctx.prisma.accountingAdjustment.count()).toBe(0);
    expect(
      await ctx.prisma.staffNotification.count({ where: { kind: "accounting.adjustment" } }),
    ).toBe(0);
  });

  it("refuse un arrêt déjà constaté, et une heure sur une issue sans remise (400)", async () => {
    const scene = await openStop();
    await resolve(scene.stopId, { outcome: "brought_back", reasonCode: "driver_offline" }).expect(
      201,
    );

    await resolve(scene.stopId, { outcome: "brought_back", reasonCode: "driver_offline" }).expect(
      409,
    );
    await resolve(scene.stopId, {
      outcome: "already_handed_over",
      reasonCode: "scan_missed",
      handedOverAt: new Date().toISOString(),
    }).expect(400);
    expect(await ctx.prisma.accountingAdjustment.count()).toBe(1);
  });

  it("un arrêt inconnu est un 404", async () => {
    await resolve("inconnu", { outcome: "brought_back", reasonCode: "driver_offline" }).expect(404);
  });
});

describe("la cloche et le droit des rattrapages", () => {
  it("🔴 la cloche dit l'issue à qui tient la lecture ; la lecture seule voit la liste mais ne constate pas", async () => {
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "rattrapages-lecture",
        label: "Rattrapages (lecture)",
        grants: [{ resource: "b2b_accounting_adjustments", action: "read" }],
      })
      .expect(201);
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "compta-seule",
        label: "Comptabilité seule",
        grants: [{ resource: "b2b_accounting", action: "write" }],
      })
      .expect(201);
    const supervisor = await staffWithRole(ctx, "superviseur-arrets", "rattrapages-lecture");
    const accountant = await staffWithRole(ctx, "compta-sans-arrets", "compta-seule");
    const scene = await openStop();

    await resolve(scene.stopId, { outcome: "brought_back", reasonCode: "driver_offline" }).expect(
      201,
    );
    await ctx.drain();

    const seen = jsonBody<StaffNotificationsSummary>(await supervisor.agent.get(MINE).expect(200));
    expect(seen.notifications).toEqual([
      expect.objectContaining({
        kind: "accounting.adjustment",
        link: `/commandes/${scene.orderId}`,
        subject: `Rattrapage : marchandise rapportée au dépôt pour ${scene.orderNumber}`,
      }),
    ]);
    expect(seen.notifications[0]?.body).toMatch(/Motif : Livreur sans réseau\./u);
    expect(
      jsonBody<StaffNotificationsSummary>(await accountant.agent.get(MINE).expect(200)),
    ).toEqual({ unread: 0, notifications: [] });

    await openStops(supervisor.agent);
    const other = await openStop();
    await resolve(
      other.stopId,
      { outcome: "brought_back", reasonCode: "driver_offline" },
      freshIntent(),
      supervisor.agent,
    ).expect(403);
    await accountant.agent.get(`${BASE}/open-stops`).expect(403);
    expect(await closedAtOf(other.stopId)).toBeNull();
  });
});
