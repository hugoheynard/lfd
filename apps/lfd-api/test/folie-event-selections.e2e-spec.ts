/**
 * E2E de **la sélection et de la place gardée** de Folie Event (`plan-e4.md`,
 * lot E4.3, § 5.2, § 5.8 et § 13) : garder, c'est prendre dans la jauge ;
 * l'échéance est unique et son balayage rend les places une seule fois ; une
 * seule sélection non close par adresse ; trois par connexion ; et la jauge
 * compte toujours exactement les billets valides ou entrés plus les places
 * gardées.
 *
 * Seul le vrai Postgres prouve les verrous, l'unicité partielle et l'égalité
 * des compteurs.
 */
import { newSecret } from "./folie-event-purchases-scene.js";
import type request from "supertest";

import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  accessOf,
  body,
  giveBack,
  myTickets,
  nextEmail,
  nextIp,
  register,
} from "./folie-event-registration-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import {
  READY,
  move,
  readyEvent,
  takenInBase,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const SELECTIONS = "/folie-event/public/selections";
const SWEEP = "/folie-event/admin/selections/sweep";
const SECRET_HEADER = "X-Folie-Event-Selection-Token";
const MINUTE_MS = 60_000;
/** La durée de garde d'un événement neuf. */
const HOLD_MINUTES = 10;

// L'horloge de l'API, recalée sur maintenant avant chaque test : seule l'échéance l'avance.
const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;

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
  ({ arcs } = await eventScene(ctx));
  image = await poster(ctx, 934);
});

interface Opened {
  readonly id: string;
  readonly secret: string;
  readonly expiresAt: string;
}

async function published(options = {}): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, arcs, image, options);
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

function openRequest(
  event: ReadyEvent,
  email = nextEmail("acheteur"),
  ip = nextIp(),
  secret = newSecret(),
) {
  return ctx
    .http()
    .post(SELECTIONS)
    .set("x-lfc-client-ip", ip)
    .send({ eventSlug: event.slug, email, name: "Ana Lopez", language: "fr", secret });
}

async function opened(event: ReadyEvent, email?: string, ip?: string): Promise<Opened> {
  return jsonBody<Opened>(await openRequest(event, email, ip).expect(201));
}

function hold(event: ReadyEvent, selection: Opened, count: number): request.Test {
  return ctx
    .http()
    .post(`${SELECTIONS}/${selection.id}/lines`)
    .set("x-lfc-client-ip", nextIp())
    .set(SECRET_HEADER, selection.secret)
    .send({ sessionId: event.sessionId, lines: [{ ticketTypeId: event.ticketTypeId, count }] });
}

function readSelection(selection: Opened, secret = selection.secret): request.Test {
  return ctx
    .http()
    .get(`${SELECTIONS}/${selection.id}`)
    .set("x-lfc-client-ip", nextIp())
    .set(SECRET_HEADER, secret);
}

const sweep = () => ctx.http().post(SWEEP).set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN);

function pastExpiry(): void {
  clock.set(new Date(clock.now().getTime() + HOLD_MINUTES * MINUTE_MS));
}

/** Les places que la jauge DOIT compter : billets valides ou entrés, gardes `held` ou `paying`. */
async function owed(sessionId: string): Promise<number> {
  const tickets = await ctx.prisma.folieEventTicket.count({
    where: { sessionId, state: { in: ["valid", "used"] } },
  });
  const holds = await ctx.prisma.folieEventSeatHold.aggregate({
    where: { sessionId, state: { in: ["held", "paying"] } },
    _sum: { count: true },
  });
  return tickets + (holds._sum.count ?? 0);
}

async function takenOfTicketType(ticketTypeId: string): Promise<number> {
  const row = await ctx.prisma.folieEventTicketTypeStock.findUnique({ where: { ticketTypeId } });
  return row?.taken ?? 0;
}

describe("Folie Events — la sélection", () => {
  it("garde des places à un prix figé, et ne se lit qu'avec son secret", async () => {
    const event = await published();
    const selection = await opened(event);
    expect(new Date(selection.expiresAt).getTime()).toBe(
      clock.now().getTime() + HOLD_MINUTES * MINUTE_MS,
    );
    await hold(event, selection, 3).expect(202);
    const view = jsonBody<{ state: string; totalCents: number; lines: { count: number }[] }>(
      await readSelection(selection).expect(200),
    );
    expect(view).toMatchObject({ state: "open", totalCents: 0, lines: [{ count: 3 }] });
    expect(await takenInBase(ctx, event.sessionId)).toBe(3);
    await readSelection(selection, "faux").expect(404);
    await ctx.http().get(`${SELECTIONS}/${selection.id}`).expect(404);
  });

  it("la même demande envoyée dix fois ouvre une sélection, et une seule", async () => {
    const event = await published();
    const [email, secret] = [nextEmail("coupure"), newSecret()];
    // Chacune d'une autre connexion : le verrou par IP ne les range pas.
    const answers = await Promise.all(
      Array.from({ length: 10 }, () => openRequest(event, email, nextIp(), secret)),
    );
    expect(answers.map(({ status }) => status)).toEqual(Array(10).fill(201));
    expect(new Set(answers.map((answer) => jsonBody<Opened>(answer).id)).size).toBe(1);
    expect(await ctx.prisma.folieEventSelection.count({ where: { email } })).toBe(1);
    await openRequest(event, nextEmail("autre"), nextIp(), secret).expect(409);
    await openRequest(event, nextEmail("court"), nextIp(), "trop-court").expect(400);
    pastExpiry();
    await openRequest(event, email, nextIp(), secret).expect(409);
  });

  it("deux sélections pour la dernière place : une seule la garde", async () => {
    const event = await published({ capacity: 1 });
    const [a, b] = await Promise.all([opened(event), opened(event)]);
    const statuses = await Promise.all([hold(event, a, 1), hold(event, b, 1)]);
    expect(statuses.map(({ status }) => status).sort()).toEqual([202, 409]);
    expect(await takenInBase(ctx, event.sessionId)).toBe(1);
    expect(await owed(event.sessionId)).toBe(1);
  });

  it("l'échéance puis le balayage rendent les places, une seule fois", async () => {
    const event = await published();
    const selection = await opened(event);
    await hold(event, selection, 4).expect(202);
    await ctx.http().post(SWEEP).expect(401);
    expect(jsonBody<{ expired: number }>(await sweep().expect(200))).toEqual({
      expired: 0,
      abandoned: 0,
      settled: 0,
    });
    pastExpiry();
    await hold(event, selection, 1).expect(409);
    expect(jsonBody<{ state: string }>(await readSelection(selection).expect(200)).state).toBe(
      "expired",
    );
    expect(jsonBody<{ expired: number }>(await sweep().expect(200))).toEqual({
      expired: 1,
      abandoned: 0,
      settled: 0,
    });
    expect(jsonBody<{ expired: number }>(await sweep().expect(200))).toEqual({
      expired: 0,
      abandoned: 0,
      settled: 0,
    });
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
    expect(await takenOfTicketType(event.ticketTypeId)).toBe(0);
    const row = await ctx.prisma.folieEventSelection.findUniqueOrThrow({
      where: { id: selection.id },
      include: { holds: true },
    });
    expect(row.state).toBe("expired");
    expect(row.holds.map(({ state }) => state)).toEqual(["released"]);
  });

  it("une prise « complète » rend d'abord les échues de la séance, puis garde", async () => {
    const event = await published({ capacity: 4 });
    const first = await opened(event);
    await hold(event, first, 4).expect(202);
    pastExpiry();
    const second = await opened(event);
    await hold(event, second, 4).expect(202);
    expect(await takenInBase(ctx, event.sessionId)).toBe(4);
    expect(await owed(event.sessionId)).toBe(4);
  });

  it("une seule sélection non close par adresse et par soirée", async () => {
    const event = await published();
    const email = nextEmail("unique");
    await opened(event, email);
    await openRequest(event, email.toUpperCase()).expect(409);
    pastExpiry();
    await opened(event, email);
  });

  it("refuse la quatrième sélection d'une même connexion sur une demi-heure", async () => {
    const event = await published();
    const ip = nextIp();
    for (let i = 0; i < 3; i += 1) {
      await opened(event, undefined, ip);
    }
    await openRequest(event, undefined, ip).expect(409);
    await opened(event, undefined, nextIp());
  });

  it("la base refuse d'effacer une sélection ou une garde", async () => {
    const event = await published();
    const selection = await opened(event);
    await hold(event, selection, 1).expect(202);
    await expect(ctx.prisma.$executeRaw`DELETE FROM "folie_event"."seat_hold"`).rejects.toThrow();
    await expect(ctx.prisma.$executeRaw`DELETE FROM "folie_event"."selection"`).rejects.toThrow();
  });

  it("la jauge égale billets valides ou entrés plus gardes, après un mélange de gestes", async () => {
    const event = await published({ capacity: 20 });
    const sent = body(event, { lines: [{ ticketTypeId: event.ticketTypeId, count: 3 }] });
    await register(ctx, event.slug, sent).expect(202);
    const a = await opened(event);
    const b = await opened(event);
    await hold(event, a, 2).expect(202);
    await hold(event, b, 2).expect(202);
    await hold(event, b, 1).expect(202);
    const view = jsonBody<{ lines: { id: string }[] }>(await readSelection(b).expect(200));
    const [line] = view.lines;
    await ctx
      .http()
      .delete(`${SELECTIONS}/${b.id}/lines/${line?.id ?? "absente"}`)
      .set("x-lfc-client-ip", nextIp())
      .set(SECRET_HEADER, b.secret)
      .expect(204);
    const token = await accessOf(ctx, sent.requestId);
    const tickets = jsonBody<{ tickets: { id: string }[] }>(
      await myTickets(ctx, token).expect(200),
    ).tickets;
    await giveBack(ctx, token, tickets[0]?.id ?? "absent").expect(204);
    expect(await takenInBase(ctx, event.sessionId)).toBe(await owed(event.sessionId));
    pastExpiry();
    await sweep().expect(200);
    const later = await opened(event);
    await hold(event, later, 1).expect(202);
    expect(await takenInBase(ctx, event.sessionId)).toBe(2 + 1);
    expect(await takenInBase(ctx, event.sessionId)).toBe(await owed(event.sessionId));
    expect(await takenOfTicketType(event.ticketTypeId)).toBe(await owed(event.sessionId));
  });
});
