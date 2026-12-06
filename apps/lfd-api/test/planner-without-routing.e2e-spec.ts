/**
 * E2E — **une colonne planifiée avant le choix du mode et de l'heure**
 * (décidé par Hugo le 2026-12-06 ;
 * `documentation/commandes/planificateur/plan-planificateur-de-commandes.md`, § 3.2).
 *
 * Ce que seul le vrai Postgres prouve : `routing` et `window_end` nuls
 * ensemble (CHECK `planned_columns_routing_shape`), deux brouillons sans
 * créneau le même jour hors de l'unicité partielle, le créneau tenu dès qu'il
 * est choisi, et la manquée `no_routing` admise par le CHECK des issues — à
 * la fermeture générale du jour (la veille à midi ici), pas avant.
 *
 * L'horloge est doublée ; chaque instant se dit relativement au jour servi.
 */
import { WORKSPACE_HEADER, localToInstant } from "@lfd/contracts";
import {
  type PlannedColumnOpened,
  type PlannedColumnWritten,
  type PlannedRoutingPayload,
  type PlannerView,
} from "@lfd/shop-contracts";

import type { PlannerSweepReport } from "../src/recurring/planned/application/commands/sweep-planned-columns.command.js";
import { CompanyStatus, CustomerRole } from "../src/platform/database/client/client.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { openFeature } from "./feature-access-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { pickupSite } from "./order-factory.js";
import { publishSalesTerms } from "./recurring-scene.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const PRO_A = "auth0|planner-unrouted-a";
const PRO_B = "auth0|planner-unrouted-b";
/** Le jour servi : trois jours devant, pour que sa veille soit à venir. */
const DAY = serviceDay(3);
const clock = new FixedClock(new Date());

let ctx: E2eContext;
let pickupId = "";
const companyOf = new Map<string, string>();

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
  companyOf.clear();
  await publishSalesTerms(ctx);
  pickupId = await pickupSite(ctx.prisma);
  for (const sub of [PRO_A, PRO_B]) {
    const user = await createUser(ctx.prisma, { auth0Sub: sub });
    const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
    await attachTo(ctx.prisma, user.id, company.id, CustomerRole.owner);
    companyOf.set(sub, company.id);
  }
  // La règle générale : la veille à midi.
  await ctx.prisma.orderCutoff.create({
    data: { pickupAddressId: null, weekday: null, daysBefore: 1, time: "12:00", graceMinutes: 0 },
  });
  await openFeature(ctx, "orderPlanner");
});

const MORNING = (): PlannedRoutingPayload => ({
  method: "pickup",
  deliveryAddress: null,
  pickupAddressId: pickupId,
  window: { start: "07:00", end: "08:00" },
});

/** La veille du jour servi, à cette heure de Paris. */
function eveAt(time: string): Date {
  const eve = new Date(`${DAY}T00:00:00.000Z`);
  eve.setUTCDate(eve.getUTCDate() - 1);
  const instant = localToInstant(eve.toISOString().slice(0, 10), time);
  if (instant === null) {
    throw new TypeError(`${time} n'existe pas à Paris ce jour-là`);
  }
  return instant;
}

function companyOfSub(sub: string): string {
  const company = companyOf.get(sub);
  if (company === undefined) {
    throw new TypeError(`${sub} n'a pas de société`);
  }
  return company;
}

async function open(sub: string, body: object): Promise<PlannedColumnOpened> {
  const response = await ctx
    .asSub(sub)
    .post("/planner/columns")
    .set(WORKSPACE_HEADER, companyOfSub(sub))
    .set(INTENT_KEY, freshIntent())
    .send(body)
    .expect(200);
  return jsonBody<PlannedColumnOpened>(response);
}

function put(sub: string, id: string, version: number, routing: PlannedRoutingPayload | null) {
  return ctx
    .asSub(sub)
    .put(`/planner/columns/${id}`)
    .set(WORKSPACE_HEADER, companyOfSub(sub))
    .send({ version, routing, lines: [{ sku: "VIE-001-1", quantity: 6 }] });
}

async function plannerOf(sub: string): Promise<PlannerView> {
  const response = await ctx
    .asSub(sub)
    .get(`/planner?from=${DAY}`)
    .set(WORKSPACE_HEADER, companyOfSub(sub))
    .expect(200);
  return jsonBody<PlannerView>(response);
}

async function sweep(): Promise<PlannerSweepReport> {
  const response = await ctx
    .http()
    .post("/admin/planner/sweep")
    .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
    .expect(200);
  return jsonBody<PlannerSweepReport>(response);
}

const stored = (id: string) => ctx.prisma.plannedColumn.findUniqueOrThrow({ where: { id } });

describe("planner — un brouillon sans mode ni heure", () => {
  it("s'ouvre sans acheminement, et la vue le sert à null", async () => {
    const { id } = await open(PRO_A, { day: DAY });
    expect(await stored(id)).toMatchObject({ routing: null, windowStart: null, windowEnd: null });
    const view = await plannerOf(PRO_A);
    expect(view.days[0]?.columns).toEqual([expect.objectContaining({ id, routing: null })]);
  });

  it("deux brouillons sans créneau le même jour sont permis", async () => {
    const first = await open(PRO_A, { day: DAY, routing: null });
    const second = await open(PRO_A, { day: DAY });
    expect(first.id).not.toBe(second.id);
  });

  it("choisit son mode et son heure ensuite ; ne le retire plus (409)", async () => {
    const { id, version } = await open(PRO_A, { day: DAY });
    const written = jsonBody<PlannedColumnWritten>(
      await put(PRO_A, id, version, MORNING()).expect(200),
    );
    expect(await stored(id)).toMatchObject({ windowStart: "07:00", windowEnd: "08:00" });
    const refused = await put(PRO_A, id, written.version, null).expect(409);
    expect(refused.body).toMatchObject({ code: "planner.routing.required" });
  });

  it("choisir le créneau d'une autre colonne du jour est refusé (409)", async () => {
    await open(PRO_A, { day: DAY, routing: MORNING() });
    const { id, version } = await open(PRO_A, { day: DAY });
    const refused = await put(PRO_A, id, version, MORNING()).expect(409);
    expect(refused.body).toMatchObject({ code: "planner.window.taken" });
  });

  it("une autre société ne la lit ni ne lui choisit un acheminement (404)", async () => {
    const { id, version } = await open(PRO_A, { day: DAY });
    expect((await plannerOf(PRO_B)).days).toEqual([]);
    await put(PRO_B, id, version, MORNING()).expect(404);
    expect((await stored(id)).routing).toBeNull();
  });
});

describe("planner — la fermeture d'un brouillon jamais acheminé", () => {
  it("se gèle à la fermeture générale : brouillon avant, manquée après", async () => {
    const { id, version } = await open(PRO_A, { day: DAY });
    await put(PRO_A, id, version, null).expect(200);
    expect((await stored(id)).convertsAt).toEqual(eveAt("12:00"));

    clock.set(eveAt("11:55"));
    expect(await sweep()).toMatchObject({ missed: 0 });
    expect(await stored(id)).toMatchObject({ status: "draft", refusalCause: null });

    clock.set(eveAt("12:05"));
    expect(await sweep()).toMatchObject({ missed: 1 });
    expect((await stored(id)).refusalCause).toBe("no_routing");
  });

  it("manquée avec sa trace, la cloche sonne, un second balayage ne refait rien", async () => {
    const { id, version } = await open(PRO_A, { day: DAY });
    await put(PRO_A, id, version, null).expect(200);

    clock.set(eveAt("12:05"));
    expect(await sweep()).toMatchObject({ missed: 1, placed: 0 });
    expect(await stored(id)).toMatchObject({
      status: "missed",
      refusalCause: "no_routing",
      refusalReason: "Mode et heure jamais choisis avant la fermeture du jour.",
    });
    expect(await ctx.prisma.order.count()).toBe(0);

    expect(await sweep()).toMatchObject({ due: 0, missed: 0 });
    expect(
      await ctx.prisma.outboxMessage.count({ where: { type: "recurring.planned_column_missed" } }),
    ).toBe(1);
  });
});
