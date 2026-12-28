/**
 * E2E de **l'inscription** à une soirée gratuite de Folie Event (`plan-e2.md`,
 * lot E2.2, § 5.2 et § 5.3) : 202 pour une demande acceptée, rejouée ou
 * plafonnée, sans que rien ne dise si une adresse est déjà inscrite ; « fermé »
 * et « complet » se refusent pour tout le monde pareil ; le plafond par adresse
 * se juge en dernier et ne garde aucune place ; la jauge ne donne jamais une
 * place de plus, même sous des inscriptions simultanées.
 *
 * Seul le vrai Postgres prouve les verrous, l'annulation de la transaction
 * plafonnée et le compte de la jauge.
 */
import type { FolieEventLiveSaleView } from "@lfd/folie-event-contracts";

import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { body, nextEmail, register, validTickets } from "./folie-event-registration-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import {
  PUBLIC,
  READY,
  move,
  put,
  read,
  readyEvent,
  takenInBase,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";

const CROWD = 100;
const CAPACITY = 50;
const MINUTE_MS = 60_000;

// L'horloge de l'API, recalée sur maintenant avant chaque test : seule « séance commencée » l'avance.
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

async function published(options = {}): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, arcs, image, options);
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

const sale = async (event: ReadyEvent) =>
  jsonBody<FolieEventLiveSaleView>(
    await ctx.http().get(`${PUBLIC}/${event.slug}/availability`).expect(200),
  );

const lines = (event: ReadyEvent, count: number) => [{ ticketTypeId: event.ticketTypeId, count }];

describe("Folie Events — s'inscrire", () => {
  it("202 : une inscription, un billet par place, la jauge prise d'autant", async () => {
    const event = await published();
    const sent = body(event, { email: " Ana.Lopez@Example.FR ", lines: lines(event, 3) });
    const response = await register(ctx, event.slug, sent).expect(202);
    expect(response.text).toBe("");
    const row = await ctx.prisma.folieEventRegistration.findUniqueOrThrow({
      where: { requestId: sent.requestId },
      include: { tickets: true },
    });
    expect(row).toMatchObject({ email: "ana.lopez@example.fr", sessionId: event.sessionId });
    expect(row.tickets).toHaveLength(3);
    expect(row.tickets[0]).toMatchObject({
      state: "valid",
      printPriceCents: 0,
      printMention: "free",
      printVenueName: "La Terrasse",
      printEventTitle: { fr: "Années 80" },
    });
    expect(new Set(row.tickets.map(({ code }) => code)).size).toBe(3);
    expect(await takenInBase(ctx, event.sessionId)).toBe(3);
  });

  it("rejouée : rien de plus ; le même identifiant pour un autre contenu : 409", async () => {
    const event = await published();
    const sent = body(event, { lines: lines(event, 2) });
    await register(ctx, event.slug, sent).expect(202);
    await register(ctx, event.slug, sent).expect(202);
    const reused = await register(ctx, event.slug, { ...sent, lines: lines(event, 1) }).expect(409);
    expect(reused.body).toMatchObject({ code: "folie_event.registration.request_reused" });
    expect(await validTickets(ctx, event.sessionId)).toBe(2);
    expect(await takenInBase(ctx, event.sessionId)).toBe(2);
  });

  it("une soirée suspendue se refuse en le disant, sans rien prendre", async () => {
    const event = await published();
    await move(ctx, event.id, "pause", READY + 1).expect(204);
    const refused = await register(ctx, event.slug, body(event)).expect(409);
    expect(refused.body).toMatchObject({ code: "folie_event.registration.closed" });
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
  });

  it("une séance commencée ne prend plus d'inscription", async () => {
    const event = await published();
    const session = await ctx.prisma.folieEventSession.findUniqueOrThrow({
      where: { id: event.sessionId },
    });
    clock.set(new Date(session.startsAt.getTime() + MINUTE_MS));
    const refused = await register(ctx, event.slug, body(event)).expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toMatch(/a commencé/u);
  });

  it("en cours de route : on s'inscrit jusqu'à la fin si l'événement le permet, et la page le dit", async () => {
    const event = await published();
    const held = await read(ctx, event.id);
    await put(ctx, event.id, "details", {
      version: held.version,
      title: held.title,
      text: held.text,
      slug: held.slug,
      opensAt: held.opensAt,
      posterUrl: held.posterUrl,
      themeId: held.theme?.id ?? null,
      venueId: held.venue?.id ?? null,
      sellsAfterStart: true,
    }).expect(204);
    const session = await ctx.prisma.folieEventSession.findUniqueOrThrow({
      where: { id: event.sessionId },
    });
    const listed = async () =>
      jsonBody<readonly { slug: string }[]>(await ctx.http().get(PUBLIC).expect(200)).some(
        ({ slug }) => slug === event.slug,
      );

    clock.set(new Date(session.startsAt.getTime() + MINUTE_MS));
    expect((await sale(event)).sessions).toMatchObject([{ open: true }]);
    expect(await listed()).toBe(true);
    await register(ctx, event.slug, body(event)).expect(202);

    clock.set(session.endsAt);
    expect((await sale(event)).sessions).toMatchObject([{ open: false }]);
    expect(await listed()).toBe(false);
    const refused = await register(ctx, event.slug, body(event)).expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toMatch(/est finie/u);
  });

  it("déclarée complète, plus personne ne s'inscrit et la page le dit ; rouverte, la vente reprend", async () => {
    const event = await published();
    const declare = async (soldOut: boolean) => {
      const { version } = await read(ctx, event.id);
      await put(ctx, event.id, "sold-out", { version, soldOut }).expect(204);
    };
    await declare(true);
    expect((await sale(event)).sessions).toMatchObject([{ remaining: 0 }]);
    const refused = await register(ctx, event.slug, body(event)).expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toMatch(/complète/u);
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
    await declare(false);
    await register(ctx, event.slug, body(event)).expect(202);
    const facts = await ctx.prisma.activityEvent.count({
      where: { type: "folie_event_event.sold_out_changed" },
    });
    expect(facts).toBe(2);
  });

  it("une soirée inconnue, ou la séance d'une autre : 404", async () => {
    const event = await published();
    const other = await published({ title: "Disco" });
    await register(ctx, "inconnue", body(event)).expect(404);
    await register(ctx, event.slug, body(other)).expect(404);
  });

  it("complète : 409 pour une adresse déjà inscrite comme pour une autre", async () => {
    const event = await published({ capacity: 4 });
    const ana = nextEmail("ana");
    await register(ctx, event.slug, body(event, { email: ana, lines: lines(event, 4) })).expect(
      202,
    );
    const again = await register(ctx, event.slug, body(event, { email: ana })).expect(409);
    const stranger = await register(ctx, event.slug, body(event)).expect(409);
    const said = (response: typeof again) => {
      const { requestId: _trace, ...rest } = jsonBody<{ requestId: string }>(response);
      return rest;
    };
    expect(said(again)).toEqual(said(stranger));
    expect(await takenInBase(ctx, event.sessionId)).toBe(4);
  });

  it("au plafond de l'adresse : 202, et aucune place prise", async () => {
    const event = await published({ capacity: 20 });
    const ana = nextEmail("ana");
    await register(ctx, event.slug, body(event, { email: ana, lines: lines(event, 5) })).expect(
      202,
    );
    const capped = body(event, { email: ana.toUpperCase(), lines: lines(event, 2) });
    await register(ctx, event.slug, capped).expect(202);
    expect(await validTickets(ctx, event.sessionId, ana)).toBe(5);
    expect(await takenInBase(ctx, event.sessionId)).toBe(5);
    const recorded = await ctx.prisma.folieEventRegistration.count({
      where: { requestId: capped.requestId },
    });
    expect(recorded).toBe(0);
  });

  it("la même adresse, deux demandes simultanées : le maximum tient", async () => {
    const event = await published({ capacity: 20 });
    const ana = nextEmail("ana");
    const sent = [1, 2].map(() => body(event, { email: ana, lines: lines(event, 4) }));
    await Promise.all(sent.map((one) => register(ctx, event.slug, one).expect(202)));
    expect(await validTickets(ctx, event.sessionId, ana)).toBe(4);
    expect(await takenInBase(ctx, event.sessionId)).toBe(4);
  });

  it(`${String(CROWD)} inscriptions simultanées pour ${String(CAPACITY)} places : jamais une de plus`, async () => {
    const event = await published({ capacity: CAPACITY });
    const responses = await Promise.all(
      Array.from({ length: CROWD }, () => register(ctx, event.slug, body(event))),
    );
    const statuses = responses.map(({ status }) => status);
    expect(statuses.filter((status) => status === 202)).toHaveLength(CAPACITY);
    expect(statuses.filter((status) => status === 409)).toHaveLength(CROWD - CAPACITY);
    expect(await validTickets(ctx, event.sessionId)).toBe(CAPACITY);
    expect(await takenInBase(ctx, event.sessionId)).toBe(CAPACITY);
  });
});
