/**
 * E2E du **compteur de la porte** de Folie Event, vu par l'équipe
 * (`plan-e3.md`, lot E3.4, § 7.1) : les billets entrés et attendus, les
 * passages, les présents contre le maximum du lieu, et la page des passages
 * signalés — avec le nom de la porte, les deux heures, et le billet
 * seulement s'il est de la société. Le droit de la porte, le mur, le 404.
 */
import type { FolieEventDoorCounterView } from "@lfd/backoffice-contracts";

import type { FolieEventDoorOpenedView } from "../src/folie-event/ticketing/door/application/door-access.views.js";
import type { FolieEventDoorPassagesView } from "../src/folie-event/ticketing/door/application/door-session.views.js";
import { TicketSigner } from "../src/folie-event/ticketing/keys/domain/ticket-signer.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { cancelTicket } from "./folie-event-guests-scene.js";
import {
  body,
  nextEmail,
  nextIp,
  register,
  ticketIdsOf,
} from "./folie-event-registration-scene.js";
import { EVENT_ROOT, eventScene, manage, MARIE_SUB, poster } from "./folie-event-scene.js";
import { READY, move, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ADMIN_SUB = "staff-e2e";
const JEAN_SUB = "staff-jean";
const DOOR = "/folie-event/door";
const DOOR_HEADER = "x-folie-event-door-token";
const DAY_MS = 24 * 60 * 60_000;

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;
let passageNumber = 0;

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
  image = await poster(ctx, 943);
});

/** Jean tient la porte, à Arcs seulement. */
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

async function published(legalEntityId = arcs, title = "Années 80"): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, legalEntityId, image, { capacity: 40, title });
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

async function doorToken(sessionId: string, label = "Porte A"): Promise<string> {
  const issued = jsonBody<{ openingCode: string }>(
    await ctx
      .asSub(ADMIN_SUB)
      .post(`${EVENT_ROOT}/sessions/${sessionId}/door-accesses`)
      .set(INTENT_KEY, freshIntent())
      .send({ label })
      .expect(201),
  );
  const opened = await ctx
    .http()
    .post(`${DOOR}/open`)
    .set("x-lfc-client-ip", nextIp())
    .send({ code: issued.openingCode })
    .expect(200);
  return jsonBody<FolieEventDoorOpenedView>(opened).token;
}

async function registered(event: ReadyEvent, name: string, count = 1): Promise<readonly string[]> {
  const sent = body(event, {
    name,
    email: nextEmail(),
    lines: [{ ticketTypeId: event.ticketTypeId, count }],
  });
  await register(ctx, event.slug, sent).expect(202);
  return ticketIdsOf(ctx, sent.requestId);
}

const qrOf = (ticketId: string) => ctx.app.get(TicketSigner, { strict: false }).sign(ticketId);

function nextClientId(): string {
  passageNumber += 1;
  return `p-${String(passageNumber)}`;
}

const entry = (ticketId: string) => ({
  clientId: nextClientId(),
  deviceAt: new Date().toISOString(),
  kind: "ticket_entry",
  qr: qrOf(ticketId),
});

const plain = (kind: "walk_in" | "exit", deviceAt = new Date()) => ({
  clientId: nextClientId(),
  deviceAt: deviceAt.toISOString(),
  kind,
});

const send = (token: string, passages: readonly object[]) =>
  ctx
    .http()
    .post(`${DOOR}/passages`)
    .set("x-lfc-client-ip", nextIp())
    .set(DOOR_HEADER, token)
    .send({ since: "0", passages })
    .expect(200);

const counter = (sessionId: string, sub = ADMIN_SUB, query = "") =>
  ctx.asSub(sub).get(`${EVENT_ROOT}/sessions/${sessionId}/door${query}`);

/** Une séance où une porte a fait passer de tout : admis, double, annulé, d'ailleurs, inconnu, hors service. */
async function busyEvening() {
  const event = await published();
  const [first = "", second = "", cancelled = ""] = await registered(event, "Ana Lopez", 3);
  await cancelTicket(ctx, cancelled).expect(204);
  const elsewhere = await published(isere, "Rétro");
  const [foreign = ""] = await registered(elsewhere, "Zoé Isère");
  const token = await doorToken(event.sessionId, "Porte B");
  await send(token, [entry(first), plain("walk_in"), plain("walk_in"), plain("exit")]);
  await send(token, [
    entry(first),
    entry(cancelled),
    entry(foreign),
    {
      clientId: nextClientId(),
      deviceAt: new Date().toISOString(),
      kind: "ticket_entry",
      ticketId: "inconnu",
    },
    plain("walk_in", new Date(Date.now() - DAY_MS)),
  ]);
  return { event, first, second, cancelled, foreign, token };
}

describe("Folie Events — le compteur de la porte, pour l'équipe", () => {
  it("compte juste après les passages, et signale ce qu'il faut voir", async () => {
    const { event, first, foreign } = await busyEvening();
    const view = jsonBody<FolieEventDoorCounterView>(await counter(event.sessionId).expect(200));
    expect(view).toMatchObject({
      entered: 1,
      expected: 2,
      // Chaque passage avec billet compte : la personne est entrée quand même (§ 2).
      ticketEntries: 5,
      walkIns: 3,
      exits: 1,
      present: 7,
      maxAttendance: 800,
      overMaximum: false,
      negative: false,
    });
    expect(view.flagged).toMatchObject({ total: 5, offset: 0, limit: 50 });
    const byOutcome = new Map(view.flagged.items.map((item) => [item.outcome, item]));
    const { code } = await ctx.prisma.folieEventTicket.findUniqueOrThrow({ where: { id: first } });
    expect(byOutcome.get("duplicate")).toMatchObject({
      accessLabel: "Porte B",
      kind: "ticket_entry",
      afterService: false,
      ticket: { id: first, code, holderName: "Ana Lopez" },
    });
    expect(byOutcome.get("cancelled")?.ticket).toMatchObject({ holderName: "Ana Lopez" });
    expect(byOutcome.get("foreign")?.ticket).toBeNull();
    expect(byOutcome.get("unknown")?.ticket).toBeNull();
    expect(byOutcome.get("walk_in")).toMatchObject({ afterService: true, ticket: null });
    const text = JSON.stringify(view);
    expect(text).not.toContain(foreign);
    expect(text).not.toContain("Zoé");
    expect(text).not.toContain("@");
  });

  it("la page des signalés est bornée", async () => {
    const { event } = await busyEvening();
    const page = jsonBody<FolieEventDoorCounterView>(
      await counter(event.sessionId, ADMIN_SUB, "?offset=1&limit=2").expect(200),
    );
    expect(page.flagged).toMatchObject({ total: 5, offset: 1, limit: 2 });
    expect(page.flagged.items).toHaveLength(2);
    await counter(event.sessionId, ADMIN_SUB, "?limit=0").expect(400);
    await counter(event.sessionId, ADMIN_SUB, "?limit=201").expect(400);
    await counter(event.sessionId, ADMIN_SUB, "?page=2").expect(400);
  });

  it("une séance sans passage : tout à zéro, les billets attendus quand même", async () => {
    const event = await published();
    await registered(event, "Ana Lopez", 2);
    const view = jsonBody<FolieEventDoorCounterView>(await counter(event.sessionId).expect(200));
    expect(view).toMatchObject({ entered: 0, expected: 2, present: 0, flagged: { total: 0 } });
  });

  /** Régression : un passage `foreign` rendait aux portes l'identifiant d'un billet d'une autre société. */
  it("les changements de la porte ne nomment pas un billet d'ailleurs ni un billet inconnu", async () => {
    const { token, foreign } = await busyEvening();
    const answer = await send(token, []);
    const { changes } = jsonBody<FolieEventDoorPassagesView>(answer);
    const hidden = changes.passages.filter(({ outcome }) =>
      ["foreign", "unknown"].includes(outcome),
    );
    expect(hidden).toHaveLength(2);
    expect(hidden.every(({ ticketId }) => ticketId === null)).toBe(true);
    expect(answer.text).not.toContain(foreign);
    expect(answer.text).not.toContain("inconnu");
  });
});

describe("Folie Events — le compteur derrière le droit et le mur", () => {
  it("sans le droit de la porte : 403", async () => {
    const event = await published();
    await counter(event.sessionId, MARIE_SUB).expect(403);
  });

  it("une séance d'une autre société ou inconnue répond 404", async () => {
    await hireJean();
    const home = await published();
    const elsewhere = await published(isere, "Rétro");
    await counter(elsewhere.sessionId, JEAN_SUB).expect(404);
    await counter(home.sessionId, JEAN_SUB).expect(200);
    await counter("inconnue").expect(404);
  });
});
