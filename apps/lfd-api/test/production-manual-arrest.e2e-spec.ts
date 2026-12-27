/**
 * E2E de **l'arrêt du plan à la main** (`documentation/fournil/arret-du-plan.md`),
 * sur le vrai Postgres jetable, par les vraies routes.
 *
 * Ce que seule cette suite prouve : le réglage aller-retour avec sa contrainte
 * en base ; l'heure passée, un client refusé et une saisie de l'équipe reçue
 * DANS le plan sans dérogation dépensée ni surtaxe, puis refusée une fois le
 * plan arrêté ; le secours, exécuté une fois à son heure ; la reprise
 * conditionnée d'une tentative vide ; la journée rouverte jamais reprise.
 *
 * L'horloge est fixée : tout part de `SERVICE_DAY`, dans une semaine.
 */
import { randomUUID } from "node:crypto";
import type { ProductionForecastView, ProductionSettingsView } from "@lfd/backoffice-contracts";
import { addDays, localToInstant } from "@lfd/contracts";

import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { AutoCloseAttempts } from "../src/production/plan/domain/ports/auto-close-attempts.js";
import { ServiceDay } from "../src/production/day/domain/value-objects/service-day.value-object.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import {
  bootstrapProductionDay,
  CROISSANT,
  MEMBER,
  SERVICE_DAY,
  STAFF,
} from "./production-day-fixture.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const SETTINGS = "/admin/production/settings";
const ARREST = `${SETTINGS}/plan-arrest`;
const EVE = addDays(SERVICE_DAY, -1);
/** Le secours : la veille à 23:00, ou le jour même à 04:00. L'heure limite est la veille à 21:00. */
const EVE_LATE = { mode: "manual", fallback: { daysBefore: 1, time: "23:00" } } as const;
const AT_FOUR = { mode: "manual", fallback: { daysBefore: 0, time: "04:00" } } as const;

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let companyId = "";
let buyerId = "";
let pickupId = "";

beforeAll(async () => {
  ({ ctx } = await bootstrapProductionDay([{ token: Clock, value: clock }]));
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  const point = await ctx.prisma.site.create({
    data: {
      label: "Labo",
      ligne1: "5 rue du Four",
      ligne2: "",
      codePostal: "73150",
      ville: "Val d'Isère",
      pays: "France",
      isDefault: true,
    },
    select: { id: true },
  });
  pickupId = point.id;
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const member = await createUser(ctx.prisma, { auth0Sub: MEMBER });
  await attachTo(ctx.prisma, member.id, company.id, CustomerRole.owner);
  companyId = company.id;
  buyerId = member.id;
});

const staff = () => ctx.asSub(STAFF);

function houseInstant(day: string, time: string): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new TypeError(`heure locale inexistante : ${day} ${time}`);
  }
  return instant;
}

async function setCutoff(time = "21:00"): Promise<void> {
  await staff()
    .put("/admin/order-cutoffs/general")
    .send({ daysBefore: 1, time, graceMinutes: 0 })
    .expect(204);
}

async function setArrest(body: object): Promise<void> {
  await staff().put(ARREST).send(body).expect(204);
}

interface Report {
  readonly outcome: string;
  readonly todayOutcome: string;
  readonly todayOverdue: boolean;
}

async function tour(): Promise<Report> {
  const response = await ctx
    .http()
    .post("/admin/production/auto-close")
    .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
    .expect(200);
  await ctx.drain();
  return jsonBody<Report>(response);
}

const CONTENT = {
  requestedDeliveryDate: SERVICE_DAY,
  fulfillmentMethod: "pickup",
  requestedWindow: { start: "07:00", end: "08:00" },
  lines: [{ sku: CROISSANT, quantity: 2 }],
};

function customerOrder() {
  return ctx
    .asSub(MEMBER)
    .post("/orders")
    .send({
      ...CONTENT,
      companyId,
      idempotencyKey: randomUUID(),
      salesTerms: null,
      pickupAddressId: pickupId,
      settlement: "account",
      note: "",
    });
}

const staffBody = () => ({
  ...CONTENT,
  companyId,
  buyerUserId: buyerId,
  settlement: "account",
  pickupAddressId: pickupId,
});

function staffOrder() {
  return staff().post("/admin/orders").set(INTENT_KEY, freshIntent()).send(staffBody());
}

async function closedAt(): Promise<Date | null> {
  const day = await ctx.prisma.productionDay.findUnique({ where: { serviceDay: SERVICE_DAY } });
  return day?.closedAt ?? null;
}

/** Les cloches de `SERVICE_DAY` : la veille, vide, a les siennes. */
async function kinds(): Promise<readonly string[]> {
  const rows = await ctx.prisma.staffNotification.findMany({
    where: {
      kind: { startsWith: "production.plan_" },
      idempotencyKey: { contains: SERVICE_DAY },
    },
    select: { kind: true },
    orderBy: { occurredAt: "asc" },
  });
  return rows.map((row) => row.kind);
}

const inscribed = () => ctx.prisma.productionOrder.count({ where: { serviceDay: SERVICE_DAY } });

describe("le réglage", () => {
  it("aller-retour, auteur figé, journalisé une fois", async () => {
    await setCutoff();
    await setArrest(AT_FOUR);
    await setArrest(AT_FOUR);

    const view = jsonBody<ProductionSettingsView>(await staff().get(SETTINGS).expect(200));
    expect(view.planArrest).toEqual(AT_FOUR);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "production_plan_arrest_setting.updated" },
    });
    expect(facts.map((fact) => fact.payload)).toEqual([
      { arrest: AT_FOUR, previous: { mode: "automatic" } },
    ]);
  });

  it("refuse (409) le mode manuel sans heure limite générale, sans rien écrire", async () => {
    const refused = await staff().put(ARREST).send(AT_FOUR).expect(409);

    expect(refused.body).toMatchObject({ code: "production.plan_arrest.no_general_cutoff" });
    expect(await ctx.prisma.productionPlanArrestSetting.count()).toBe(0);
  });

  it("refuse (400) un mode manuel sans secours, ou un secours mal formé", async () => {
    await setCutoff();
    for (const body of [
      { mode: "manual" },
      { mode: "manual", fallback: { daysBefore: 2, time: "04:00" } },
      { mode: "manual", fallback: { daysBefore: 0, time: "25:00" } },
      { mode: "automatic", fallback: { daysBefore: 0, time: "04:00" } },
    ]) {
      await staff().put(ARREST).send(body).expect(400);
    }
    expect(await ctx.prisma.productionPlanArrestSetting.count()).toBe(0);
  });

  it("la base refuse d'elle-même un mode et un secours qui ne vont pas ensemble", async () => {
    const row = { key: "house", updatedAt: new Date(), updatedByStaffId: "s" };
    for (const data of [
      { ...row, mode: "manual" },
      { ...row, mode: "manual", fallbackDaysBefore: 0 },
      { ...row, mode: "manual", fallbackTime: "04:00" },
      { ...row, mode: "manual", fallbackDaysBefore: 0, fallbackTime: "99:99" },
      { ...row, mode: "automatic", fallbackDaysBefore: 1, fallbackTime: "04:00" },
    ]) {
      await expect(ctx.prisma.productionPlanArrestSetting.create({ data })).rejects.toThrow(
        /production_plan_arrest_setting_fallback/u,
      );
    }
  });
});

describe("l'heure passée, en manuel", () => {
  beforeEach(async () => {
    await setCutoff();
    await setArrest(AT_FOUR);
    await customerOrder().expect(201);
    clock.set(houseInstant(EVE, "21:03"));
  });

  it("aucun arrêt, une seule alerte sur plusieurs tours ; le prévisionnel attend sans retard", async () => {
    expect((await tour()).outcome).toBe("awaiting");
    clock.advanceMs(5 * 60 * 1000);
    expect((await tour()).outcome).toBe("awaiting");

    expect(await closedAt()).toBeNull();
    expect(
      await ctx.prisma.productionAutoCloseAttempt.count({ where: { serviceDay: SERVICE_DAY } }),
    ).toBe(0);
    expect(await kinds()).toEqual(["production.plan_awaiting_arrest"]);
    const view = jsonBody<ProductionForecastView>(
      await staff()
        .get(`/admin/production/forecast?from=${SERVICE_DAY}&to=${SERVICE_DAY}`)
        .expect(200),
    );
    expect(view.days[0]).toMatchObject({
      state: "open",
      manualArrest: {
        awaiting: true,
        fallbackAt: houseInstant(SERVICE_DAY, "04:00").toISOString(),
      },
    });
  });

  it("le client est refusé, la saisie de l'équipe entre au plan sans rien dépenser", async () => {
    await staff()
      .put("/admin/order-late-fee")
      .send({ fee: { mode: "amount", cents: 500 }, vatRatePercent: 20 })
      .expect(204);
    await staff()
      .post("/admin/order-cutoff-waivers")
      .send({ companyId, fulfillmentDate: SERVICE_DAY, reason: "Client en tournée" })
      .expect(201);
    const refused = await customerOrder().expect(409);
    expect(refused.body).toMatchObject({ code: "orders.cutoff.past" });

    const estimate = await staff().post("/admin/orders/estimate").send(staffBody()).expect(200);
    expect(estimate.body).toMatchObject({
      refusal: null,
      cutoff: { status: "open", awaitingPlanArrest: true },
    });
    const placed = jsonBody<{ readonly id: string }>(await staffOrder().expect(201));

    const order = await ctx.prisma.order.findUniqueOrThrow({ where: { id: placed.id } });
    expect(order).toMatchObject({ lateFeeCents: 0, placedOffPlan: false });
    expect(await ctx.prisma.orderCutoffWaiver.count({ where: { usedAt: null } })).toBe(1);

    // L'arrêt à la main l'inscrit, puis ferme la saisie.
    await staff().post(`/admin/production/batch/${SERVICE_DAY}/close`).expect(201);
    await ctx.drain();
    expect(await inscribed()).toBe(2);
  });

  it("plan arrêté, la saisie de l'équipe est refusée comme aujourd'hui", async () => {
    await staff().post(`/admin/production/batch/${SERVICE_DAY}/close`).expect(201);
    await ctx.drain();

    const refused = await staffOrder().expect(409);
    expect(refused.body).toMatchObject({ code: "orders.cutoff.past" });
  });

  it("minuit passé, l'équipe saisit encore pour le jour même, jusqu'au secours", async () => {
    clock.set(houseInstant(SERVICE_DAY, "01:00"));
    await staffOrder().expect(201);

    clock.set(houseInstant(SERVICE_DAY, "04:00"));
    await staffOrder().expect(409);
  });

  it("repassé en automatique, la saisie est refusée et le tour suivant arrête", async () => {
    await tour();
    await setArrest({ mode: "automatic" });

    await staffOrder().expect(409);
    expect((await tour()).outcome).toBe("closed");
    expect(await closedAt()).not.toBeNull();
  });

  it("un arrêt anticipé dit « à partir de »", async () => {
    clock.set(houseInstant(EVE, "20:00"));
    const refused = await staff().post(`/admin/production/batch/${SERVICE_DAY}/close`).expect(409);

    expect(jsonBody<{ message: string }>(refused).message).toContain(
      "peut être arrêté à partir de l'heure limite générale",
    );
  });
});

describe("entre l'heure limite et l'arrêt possible, en manuel", () => {
  it("l'équipe saisit pendant le rattrapage, sans dérogation ni surtaxe", async () => {
    await staff()
      .put("/admin/order-cutoffs/general")
      .send({ daysBefore: 1, time: "21:00", graceMinutes: 60 })
      .expect(204);
    await setArrest(AT_FOUR);
    clock.set(houseInstant(EVE, "21:30"));

    const placed = jsonBody<{ readonly id: string }>(await staffOrder().expect(201));
    const order = await ctx.prisma.order.findUniqueOrThrow({ where: { id: placed.id } });
    expect(order).toMatchObject({ lateFeeCents: 0, placedOffPlan: false });
    await customerOrder().expect(409);
  });

  it("l'équipe saisit avant l'heure du réassort, plus tardive que l'heure limite", async () => {
    await setCutoff("18:00");
    await setArrest(AT_FOUR);
    clock.set(houseInstant(EVE, "18:30"));

    await staffOrder().expect(201);
  });
});

describe("l'arrêt de secours", () => {
  it("posé après son heure, il n'arrête pas le plan du jour d'office", async () => {
    await setCutoff();
    await customerOrder().expect(201);
    clock.set(houseInstant(SERVICE_DAY, "14:00"));
    await setArrest(AT_FOUR);
    clock.set(houseInstant(SERVICE_DAY, "14:05"));

    expect((await tour()).todayOutcome).toBe("unarmed");
    expect(await closedAt()).toBeNull();
  });

  it("arrête une fois, à son heure, signé par le système, et le dit", async () => {
    await setCutoff();
    await setArrest(EVE_LATE);
    await customerOrder().expect(201);

    clock.set(houseInstant(EVE, "22:55"));
    expect((await tour()).outcome).toBe("awaiting");
    clock.set(houseInstant(EVE, "23:00"));
    expect((await tour()).outcome).toBe("closed");
    expect((await tour()).outcome).toBe("nothing");

    const day = await ctx.prisma.productionDay.findUnique({ where: { serviceDay: SERVICE_DAY } });
    expect(day).toMatchObject({ closedBy: "auto-close" });
    expect(await inscribed()).toBe(1);
    expect(await kinds()).toEqual([
      "production.plan_awaiting_arrest",
      "production.plan_fallback_arrested",
    ]);
  });

  it("le jour même : l'alerte d'aujourd'hui se tait avant lui", async () => {
    await setCutoff();
    await setArrest(AT_FOUR);
    await customerOrder().expect(201);

    clock.set(houseInstant(SERVICE_DAY, "03:55"));
    expect(await tour()).toMatchObject({ todayOutcome: "awaiting", todayOverdue: false });
    clock.set(houseInstant(SERVICE_DAY, "04:00"));
    expect(await tour()).toMatchObject({ todayOutcome: "closed", todayOverdue: false });
    expect(await kinds()).not.toContain("production.plan_today_not_arrested");
  });

  it("l'heure limite repoussée au-delà du secours le repousse à elle, pas d'un jour", async () => {
    await setCutoff();
    await setArrest(EVE_LATE);
    await setCutoff("23:30");
    await customerOrder().expect(201);

    clock.set(houseInstant(EVE, "23:10"));
    expect((await tour()).outcome).toBe("nothing");
    clock.set(houseInstant(EVE, "23:30"));
    expect((await tour()).outcome).toBe("closed");
  });

  it("jour fermé : ni alerte ni secours", async () => {
    await setCutoff();
    await setArrest(EVE_LATE);
    await customerOrder().expect(201);
    await staff().post(`${SETTINGS}/closed-days`).send({ date: SERVICE_DAY }).expect(204);

    for (const time of ["21:05", "23:05"]) {
      clock.set(houseInstant(EVE, time));
      expect((await tour()).outcome).toBe("nothing");
    }
    expect(await kinds()).toEqual([]);
    expect(await closedAt()).toBeNull();
  });

  it("reprend une tentative vide d'avant la bascule en manuel", async () => {
    await setCutoff();
    clock.set(houseInstant(EVE, "21:02"));
    expect((await tour()).outcome).toBe("empty");

    await setArrest(EVE_LATE);
    await staffOrder().expect(201);
    clock.set(houseInstant(EVE, "23:00"));

    expect((await tour()).outcome).toBe("closed");
    expect(
      await ctx.prisma.productionAutoCloseAttempt.findMany({ where: { serviceDay: SERVICE_DAY } }),
    ).toMatchObject([{ serviceDay: SERVICE_DAY, outcome: "closed", failure: null }]);
  });

  it("la reprise est conditionnée en base : une seule instance, jamais une issue autre que vide", async () => {
    const attempts = ctx.app.get(AutoCloseAttempts);
    const day = ServiceDay.of(SERVICE_DAY);
    const evening = houseInstant(EVE, "21:02");
    const fallbackAt = houseInstant(EVE, "23:00");
    await attempts.claim(day, evening);
    await attempts.settle(day, "empty", null, evening);

    const taken = await Promise.all([
      attempts.reclaimEmpty(day, fallbackAt, fallbackAt),
      attempts.reclaimEmpty(day, fallbackAt, fallbackAt),
    ]);
    expect([...taken].sort()).toEqual([false, true]);

    await attempts.settle(day, "failed", "panne", fallbackAt);
    expect(await attempts.reclaimEmpty(day, houseInstant(SERVICE_DAY, "04:00"), fallbackAt)).toBe(
      false,
    );
  });
});

describe("une journée rouverte", () => {
  it("n'est jamais reprise, et sonne une fois après le secours", async () => {
    await setCutoff();
    await setArrest(EVE_LATE);
    await customerOrder().expect(201);
    clock.set(houseInstant(EVE, "21:05"));
    await staff().post(`/admin/production/batch/${SERVICE_DAY}/close`).expect(201);
    await ctx.drain();
    clock.advanceMs(60 * 1000);
    await staff().post(`/admin/production/batch/${SERVICE_DAY}/reopen`).expect(201);
    await ctx.drain();

    clock.set(houseInstant(EVE, "23:05"));
    expect((await tour()).outcome).toBe("reopened");
    expect((await tour()).outcome).toBe("reopened");
    // Le secours a sonné : la saisie de l'équipe est refermée.
    await staffOrder().expect(409);
    await setArrest({ mode: "automatic" });
    expect((await tour()).outcome).toBe("nothing");

    expect(await closedAt()).toBeNull();
    expect(await kinds()).toEqual(["production.plan_not_arrested"]);
  });
});
