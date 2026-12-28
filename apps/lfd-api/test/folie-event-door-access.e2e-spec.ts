/**
 * E2E des **accès de porte** de Folie Event (`plan-e3.md`, lot E3.1, § 6.1 et
 * § 7) : un responsable ouvre l'accès d'un téléphone, le téléphone lit le code
 * une seule fois et reçoit son jeton, que le garde de la porte reconnaît
 * jusqu'à la coupure ou la fin du dépôt. Le mur entre sociétés et le droit de
 * la porte tiennent les routes de l'équipe.
 */
import type {
  FolieEventDoorAccessIssuedView,
  FolieEventDoorAccessView,
  FolieEventDoorOpenedView,
} from "../src/folie-event/ticketing/door/application/door-access.views.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { EVENT_ROOT, eventScene, manage, MARIE_SUB, poster } from "./folie-event-scene.js";
import { READY, move, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ADMIN_SUB = "staff-e2e";
const JEAN_SUB = "staff-jean";
const DOOR = "/folie-event/door";
const DOOR_HEADER = "x-folie-event-door-token";
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;
/** Chaque ouverture vient d'une adresse à elle : le débit par IP n'est pas ce qu'on éprouve ici. */
let caller = 0;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: Clock, value: clock }],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  image = await poster(ctx, 941);
});

/** Jean tient le droit de la porte et ne gère que « Les Arcs ». */
async function hireJean(): Promise<void> {
  const person = await ctx.prisma.staffUser.create({
    data: {
      firstName: "Jean",
      lastName: "Portier",
      email: "jean@lfc.test",
      role: "communication",
      status: "active",
      auth0Id: JEAN_SUB,
    },
  });
  await ctx.prisma.staffPermissionOverride.create({
    data: {
      staffUserId: person.id,
      resource: "folie_event_door",
      action: "write",
      effect: "allow",
    },
  });
  await manage(ctx, person.id, [arcs]);
}

async function published(legalEntityId = arcs): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, legalEntityId, image);
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

const issue = (sessionId: string, sub = ADMIN_SUB, key = freshIntent(), label = "Porte B") =>
  ctx
    .asSub(sub)
    .post(`${EVENT_ROOT}/sessions/${sessionId}/door-accesses`)
    .set(INTENT_KEY, key)
    .send({ label });

async function issued(sessionId: string): Promise<FolieEventDoorAccessIssuedView> {
  return jsonBody<FolieEventDoorAccessIssuedView>(await issue(sessionId).expect(201));
}

const open = (code: string) => {
  caller += 1;
  return ctx
    .http()
    .post(`${DOOR}/open`)
    .set("x-lfc-client-ip", `10.0.0.${String(caller % 250)}`)
    .send({ code });
};

const pass = (token: string) => ctx.http().get(`${DOOR}/access`).set(DOOR_HEADER, token);

const accessesOf = async (sessionId: string): Promise<readonly FolieEventDoorAccessView[]> =>
  jsonBody<FolieEventDoorAccessView[]>(
    await ctx.asSub(ADMIN_SUB).get(`${EVENT_ROOT}/sessions/${sessionId}/door-accesses`).expect(200),
  );

async function sessionEnd(sessionId: string): Promise<Date> {
  const session = await ctx.prisma.folieEventSession.findUniqueOrThrow({
    where: { id: sessionId },
  });
  return session.endsAt;
}

describe("Folie Events — ouvrir l'accès d'un téléphone de porte", () => {
  it("le code se lit une fois, ne se garde nulle part, et ouvre un jeton que le garde reconnaît", async () => {
    const event = await published();
    const { id, openingCode } = await issued(event.sessionId);
    expect(Buffer.from(openingCode, "base64url")).toHaveLength(16);

    const opened = jsonBody<FolieEventDoorOpenedView>(await open(openingCode).expect(200));
    const [accessId, secret = ""] = opened.token.split(".");
    expect(accessId).toBe(id);
    expect(Buffer.from(secret, "base64url")).toHaveLength(32);
    await open(openingCode).expect(404);

    const row = await ctx.prisma.folieEventDoorAccess.findUniqueOrThrow({ where: { id } });
    expect(JSON.stringify(row)).not.toContain(openingCode);
    expect(JSON.stringify(row)).not.toContain(secret);
    expect(row.scanUntil).toEqual(await sessionEnd(event.sessionId));

    const seen = await pass(opened.token).expect(200);
    expect(seen.body).toMatchObject({ label: "Porte B", canScan: true, canDeposit: true });
    expect(JSON.stringify(seen.body)).not.toContain("@");
    expect(await accessesOf(event.sessionId)).toMatchObject([{ id, state: "opened" }]);
  });

  it("deux lectures simultanées du même code : une seule ouvre", async () => {
    const event = await published();
    const { openingCode } = await issued(event.sessionId);
    const answers = await Promise.all([open(openingCode), open(openingCode), open(openingCode)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 404, 404]);
  });

  it("un code faux et un code expiré reçoivent le même 404", async () => {
    const event = await published();
    const { openingCode } = await issued(event.sessionId);
    const wrong = jsonBody<{ code: string }>(await open("pas-un-code").expect(404));
    clock.set(new Date(clock.now().getTime() + 15 * MINUTE_MS));
    const expired = await open(openingCode).expect(404);
    expect(expired.body).toMatchObject({ code: wrong.code });
    expect(await accessesOf(event.sessionId)).toMatchObject([{ state: "expired" }]);
  });

  it("un accès coupé avant d'être lu ne s'ouvre plus", async () => {
    const event = await published();
    const { id, openingCode } = await issued(event.sessionId);
    await ctx.asSub(ADMIN_SUB).post(`${EVENT_ROOT}/door-accesses/${id}/revoke`).expect(204);
    await open(openingCode).expect(404);
  });

  it("le rejeu de la même intention reçoit un 409 et ne crée rien", async () => {
    const event = await published();
    const key = freshIntent();
    await issue(event.sessionId, ADMIN_SUB, key).expect(201);
    const again = await issue(event.sessionId, ADMIN_SUB, key).expect(409);
    expect(again.body).toMatchObject({ code: "folie_event.door.opening_already_shown" });
    expect(await ctx.prisma.folieEventDoorAccess.count()).toBe(1);
  });

  it("refuse un brouillon, une séance finie, et un nom vide", async () => {
    const draft = await readyEvent(ctx, arcs, image);
    await issue(draft.sessionId).expect(409);
    const event = await published();
    await issue(event.sessionId, ADMIN_SUB, freshIntent(), "  ").expect(400);
    clock.set(await sessionEnd(event.sessionId));
    await issue(event.sessionId).expect(409);
    expect(await ctx.prisma.folieEventDoorAccess.count()).toBe(0);
  });

  it("le journal dit qui a ouvert et coupé, sans code ni secret", async () => {
    const event = await published();
    const { id, openingCode } = await issued(event.sessionId);
    await ctx.asSub(ADMIN_SUB).post(`${EVENT_ROOT}/door-accesses/${id}/revoke`).expect(204);
    await ctx.asSub(ADMIN_SUB).post(`${EVENT_ROOT}/door-accesses/${id}/revoke`).expect(204);
    await ctx.drain();
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectType: "folie_event_door_access" },
      orderBy: { id: "asc" },
    });
    expect(facts.map(({ type }) => type)).toEqual([
      "folie_event_door_access.issued",
      "folie_event_door_access.revoked",
    ]);
    expect(JSON.stringify(facts)).not.toContain(openingCode);
  });
});

describe("Folie Events — le garde de la porte", () => {
  it("refuse un jeton absent, faux, ou au mauvais secret", async () => {
    const event = await published();
    const { id, openingCode } = await issued(event.sessionId);
    await open(openingCode).expect(200);
    await ctx.http().get(`${DOOR}/access`).expect(403);
    await pass("n-importe-quoi").expect(403);
    await pass(`${id}.${Buffer.alloc(32).toString("base64url")}`).expect(403);
  });

  it("un accès coupé est refusé aussitôt", async () => {
    const event = await published();
    const { id, openingCode } = await issued(event.sessionId);
    const { token } = jsonBody<FolieEventDoorOpenedView>(await open(openingCode).expect(200));
    await pass(token).expect(200);
    await ctx.asSub(ADMIN_SUB).post(`${EVENT_ROOT}/door-accesses/${id}/revoke`).expect(204);
    await pass(token).expect(403);
    expect(await accessesOf(event.sessionId)).toMatchObject([{ id, state: "revoked" }]);
  });

  it("après la séance, il dépose sans scanner ; après le dépôt, plus rien", async () => {
    const event = await published();
    const { openingCode } = await issued(event.sessionId);
    const { token } = jsonBody<FolieEventDoorOpenedView>(await open(openingCode).expect(200));
    const end = await sessionEnd(event.sessionId);
    clock.set(new Date(end.getTime() + MINUTE_MS));
    const late = await pass(token).expect(200);
    expect(late.body).toMatchObject({ canScan: false, canDeposit: true });
    clock.set(new Date(end.getTime() + 7 * DAY_MS));
    await pass(token).expect(403);
  });
});

describe("Folie Events — les accès de porte derrière le droit et le mur", () => {
  it("sans le droit de la porte : 403 sur chaque route de l'équipe", async () => {
    const event = await published();
    const { id } = await issued(event.sessionId);
    await issue(event.sessionId, MARIE_SUB).expect(403);
    await ctx
      .asSub(MARIE_SUB)
      .get(`${EVENT_ROOT}/sessions/${event.sessionId}/door-accesses`)
      .expect(403);
    await ctx.asSub(MARIE_SUB).post(`${EVENT_ROOT}/door-accesses/${id}/revoke`).expect(403);
  });

  it("une séance ou un accès d'une autre société répond 404", async () => {
    await hireJean();
    const elsewhere = await published(isere);
    const { id } = await issued(elsewhere.sessionId);
    await issue(elsewhere.sessionId, JEAN_SUB).expect(404);
    await ctx
      .asSub(JEAN_SUB)
      .get(`${EVENT_ROOT}/sessions/${elsewhere.sessionId}/door-accesses`)
      .expect(404);
    await ctx.asSub(JEAN_SUB).post(`${EVENT_ROOT}/door-accesses/${id}/revoke`).expect(404);
    expect(await accessesOf(elsewhere.sessionId)).toMatchObject([{ id, state: "pending" }]);
    const home = await published();
    await issue(home.sessionId, JEAN_SUB).expect(201);
  });

  it("une séance inconnue répond 404", async () => {
    await ctx.asSub(ADMIN_SUB).get(`${EVENT_ROOT}/sessions/inconnue/door-accesses`).expect(404);
  });
});
