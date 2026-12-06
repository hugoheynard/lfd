/**
 * E2E — **reprendre une commande planifiée manquée sans mode ni heure**
 * (`documentation/commandes/planificateur/plan-reprise-commande-sans-creneau.md`).
 *
 * Ce que seul le vrai Postgres prouve : la lecture publiée par le
 * planificateur (manquée, `no_routing`, sans commande, jour à venir), le
 * brouillon créé atomiquement contre l'unicité par société, la commande et sa
 * colonne écrites dans la même transaction (CHECK des issues compris), et
 * l'annulation des deux quand la colonne refuse — jour changé, colonne déjà
 * reprise, colonne d'une autre société.
 *
 * L'horloge est doublée ; chaque instant se dit relativement au jour servi.
 */
import type {
  AdminPlacedOrderResponse,
  OrderDraftResponse,
  UnroutedPlannedColumnDrafted,
  UnroutedPlannedColumnView,
} from "@lfd/contracts";
import { WORKSPACE_HEADER, addDays, localToInstant } from "@lfd/contracts";
import type { PlannedColumnOpened, PlannerView } from "@lfd/shop-contracts";

import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE, admin } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { openFeature } from "./feature-access-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { pickupSite } from "./order-factory.js";
import { publishSalesTerms } from "./recurring-scene.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const PRO_A = "auth0|planner-recovery-a";
const PRO_B = "auth0|planner-recovery-b";
/** Le jour servi : trois jours devant, pour que sa veille soit à venir. */
const DAY = serviceDay(3);
const LINES = [{ sku: "VIE-001-1", quantity: 6 }];
const clock = new FixedClock(new Date());

let ctx: E2eContext;
let pickupId = "";
const members = new Map<string, { readonly companyId: string; readonly userId: string }>();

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
  await publishSalesTerms(ctx);
  pickupId = await pickupSite(ctx.prisma);
  for (const sub of [PRO_A, PRO_B]) {
    const user = await createUser(ctx.prisma, { auth0Sub: sub });
    const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
    await ctx.prisma.company.update({
      where: { id: company.id },
      data: { grantedTerms: [DeferredTerm.monthly] },
    });
    await attachTo(ctx.prisma, user.id, company.id, CustomerRole.owner);
    members.set(sub, { companyId: company.id, userId: user.id });
  }
  // La règle générale : la veille à midi.
  await ctx.prisma.orderCutoff.create({
    data: { pickupAddressId: null, weekday: null, daysBefore: 1, time: "12:00", graceMinutes: 0 },
  });
  await openFeature(ctx, "orderPlanner");
});

function member(sub: string): { readonly companyId: string; readonly userId: string } {
  const found = members.get(sub);
  if (found === undefined) {
    throw new TypeError(`${sub} n'a pas de société`);
  }
  return found;
}

/** La veille du jour servi, à cette heure de Paris. */
function eveAt(time: string): Date {
  const instant = localToInstant(addDays(DAY, -1), time);
  if (instant === null) {
    throw new TypeError(`${time} n'existe pas à Paris ce jour-là`);
  }
  return instant;
}

/**
 * Une colonne remplie sans mode ni heure, manquée au balayage d'après la
 * fermeture. L'horloge revient ensuite avant la fermeture : la saisie de
 * l'équipe s'y juge sans rattrapage, qui s'éprouve ailleurs.
 */
async function missedColumn(sub: string): Promise<string> {
  const { companyId } = member(sub);
  const opened = await ctx
    .asSub(sub)
    .post("/planner/columns")
    .set(WORKSPACE_HEADER, companyId)
    .set(INTENT_KEY, freshIntent())
    .send({ day: DAY })
    .expect(200);
  const { id, version } = jsonBody<PlannedColumnOpened>(opened);
  await ctx
    .asSub(sub)
    .put(`/planner/columns/${id}`)
    .set(WORKSPACE_HEADER, companyId)
    .send({ version, routing: null, lines: LINES })
    .expect(200);
  clock.set(eveAt("12:05"));
  await ctx
    .http()
    .post("/admin/planner/sweep")
    .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
    .expect(200);
  clock.set(eveAt("11:00"));
  return id;
}

async function unrouted(): Promise<readonly UnroutedPlannedColumnView[]> {
  return jsonBody<readonly UnroutedPlannedColumnView[]>(
    await admin(ctx).get("/admin/planner/unrouted").expect(200),
  );
}

function draftFrom(columnId: string) {
  return admin(ctx).post(`/admin/planner/unrouted/${columnId}/draft`);
}

/** La saisie de l'équipe au compte, estimée puis passée au total vu. */
async function placeFor(sub: string, status: number, over: Record<string, unknown> = {}) {
  const { companyId, userId } = member(sub);
  const body = {
    companyId,
    buyerUserId: userId,
    settlement: "account",
    requestedDeliveryDate: DAY,
    fulfillmentMethod: "pickup",
    pickupAddressId: pickupId,
    requestedWindow: { start: "07:00", end: "08:00" },
    lines: LINES,
    ...over,
  };
  const estimate = await admin(ctx).post("/admin/orders/estimate").send(body).expect(200);
  const seen = (estimate.body as { amounts: { totalCents: number } | null }).amounts?.totalCents;
  return admin(ctx)
    .post("/admin/orders")
    .set(INTENT_KEY, freshIntent())
    .send({ ...body, expectedTotalCents: seen })
    .expect(status);
}

const stored = (id: string) => ctx.prisma.plannedColumn.findUniqueOrThrow({ where: { id } });

describe("planner — la reprise d'une commande manquée sans mode ni heure", () => {
  it("listée, reprise en saisie, passée : la colonne est commandée et porte sa commande", async () => {
    const id = await missedColumn(PRO_A);
    const { companyId, userId } = member(PRO_A);
    expect(await unrouted()).toEqual([
      expect.objectContaining({ columnId: id, companyId, buyerUserId: userId, serviceDay: DAY }),
    ]);

    const drafted = jsonBody<UnroutedPlannedColumnDrafted>(await draftFrom(id).expect(201));
    expect(drafted).toEqual({ companyId });
    const { draft } = jsonBody<OrderDraftResponse>(
      await admin(ctx).get(`/admin/order-drafts/${companyId}`).expect(200),
    );
    expect(draft).toMatchObject({
      buyerUserId: userId,
      requestedDeliveryDate: DAY,
      requestedWindow: null,
      plannedColumnId: id,
      lines: [expect.objectContaining(LINES[0])],
    });

    const placed = jsonBody<AdminPlacedOrderResponse>(
      await placeFor(PRO_A, 201, { plannedColumnId: id }),
    );
    expect(await stored(id)).toMatchObject({
      status: "placed",
      orderId: placed.id,
      refusalCause: null,
      refusalReason: null,
      routing: null,
    });
    const order = await ctx.prisma.order.findUniqueOrThrow({ where: { id: placed.id } });
    expect(order.fromPlannedColumnId).toBe(id);
    expect(await unrouted()).toEqual([]);
    const planner = jsonBody<PlannerView>(
      await ctx
        .asSub(PRO_A)
        .get(`/planner?from=${DAY}`)
        .set(WORKSPACE_HEADER, companyId)
        .expect(200),
    );
    expect(planner.days[0]?.columns).toEqual([
      expect.objectContaining({ id, status: "placed", orderId: placed.id }),
    ]);
  });

  it("reprise deux fois : la seconde commande est refusée (409) et ne s'écrit pas", async () => {
    const id = await missedColumn(PRO_A);
    await placeFor(PRO_A, 201, { plannedColumnId: id });

    const refused = await placeFor(PRO_A, 409, { plannedColumnId: id });
    expect(refused.body).toMatchObject({ code: "orders.planned_column.already_served" });
    expect(await ctx.prisma.order.count()).toBe(1);
  });

  it("un autre jour que la colonne est refusé (409) : ni commande, ni colonne touchée", async () => {
    const id = await missedColumn(PRO_A);

    const refused = await placeFor(PRO_A, 409, {
      plannedColumnId: id,
      requestedDeliveryDate: addDays(DAY, 1),
    });
    expect(refused.body).toMatchObject({ code: "planner.column.day_mismatch" });
    expect(await ctx.prisma.order.count()).toBe(0);
    expect(await stored(id)).toMatchObject({ status: "missed", orderId: null });
  });

  it("une saisie déjà en cours pour la société est refusée (409), et n'est pas écrasée", async () => {
    const id = await missedColumn(PRO_A);
    const { companyId } = member(PRO_A);
    await admin(ctx)
      .put(`/admin/order-drafts/${companyId}`)
      .send({ note: "appel en cours" })
      .expect(200);

    const refused = await draftFrom(id).expect(409);
    expect(refused.body).toMatchObject({ code: "orders.planned_recovery.draft_open" });
    const { draft } = jsonBody<OrderDraftResponse>(
      await admin(ctx).get(`/admin/order-drafts/${companyId}`).expect(200),
    );
    expect(draft?.note).toBe("appel en cours");
    expect(draft?.plannedColumnId).toBeUndefined();
  });

  it("détachée, la commande passe en saisie ordinaire et la colonne reste manquée", async () => {
    const id = await missedColumn(PRO_A);

    const placed = jsonBody<AdminPlacedOrderResponse>(await placeFor(PRO_A, 201));
    const order = await ctx.prisma.order.findUniqueOrThrow({ where: { id: placed.id } });
    expect(order.fromPlannedColumnId).toBeNull();
    expect(await stored(id)).toMatchObject({
      status: "missed",
      orderId: null,
      refusalCause: "no_routing",
    });
    expect((await unrouted()).map((row) => row.columnId)).toEqual([id]);
  });
});

describe("planner — la reprise et le mur entre deux sociétés", () => {
  it("le brouillon se crée chez la société de la colonne, et l'autre ne la voit pas", async () => {
    const id = await missedColumn(PRO_A);
    const a = member(PRO_A);
    const b = member(PRO_B);

    expect(jsonBody<UnroutedPlannedColumnDrafted>(await draftFrom(id).expect(201))).toEqual({
      companyId: a.companyId,
    });
    expect(await ctx.prisma.orderDraft.count({ where: { companyId: b.companyId } })).toBe(0);
    const plannerOfB = jsonBody<PlannerView>(
      await ctx
        .asSub(PRO_B)
        .get(`/planner?from=${DAY}`)
        .set(WORKSPACE_HEADER, b.companyId)
        .expect(200),
    );
    expect(plannerOfB.days).toEqual([]);
  });

  it("une commande d'une autre société ne voit pas la colonne (404) : rien ne s'écrit", async () => {
    const id = await missedColumn(PRO_A);

    const refused = await placeFor(PRO_B, 404, { plannedColumnId: id });
    expect(refused.body).toMatchObject({ code: "planner.column.not_found" });
    expect(await ctx.prisma.order.count()).toBe(0);
    expect(await stored(id)).toMatchObject({ status: "missed", orderId: null });
  });

  it("une colonne inconnue ou déjà reprise n'ouvre aucun brouillon (404)", async () => {
    const id = await missedColumn(PRO_A);
    await placeFor(PRO_A, 201, { plannedColumnId: id });

    const refused = await draftFrom(id).expect(404);
    expect(refused.body).toMatchObject({ code: "orders.planned_recovery.not_found" });
    await draftFrom("col_absente").expect(404);
    expect(await ctx.prisma.orderDraft.count()).toBe(0);
  });
});
