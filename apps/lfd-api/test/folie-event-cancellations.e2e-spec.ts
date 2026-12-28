/**
 * E2E des **annulations par l'équipe** de Folie Event (`plan-e2.md`, lot
 * E2.4, § 5.1, § 7 et § 8.2) : annuler une soirée annule tous ses billets et
 * rend leurs places, dans la transaction de l'annulation, même sous des
 * inscriptions simultanées ; annuler un billet rend sa place avant la
 * séance, et la garde une fois la séance commencée.
 */
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { cancelTicket, offerBody, offered, recipient } from "./folie-event-guests-scene.js";
import {
  body,
  nextEmail,
  register,
  ticketIdsOf,
  validTickets,
} from "./folie-event-registration-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import {
  READY,
  move,
  readyEvent,
  takenInBase,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";

const MINUTE_MS = 60_000;
const WAVE = 12;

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
  image = await poster(ctx, 937);
});

async function published(options = {}): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, arcs, image, options);
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

/** L'annulation de la soirée, à la version de l'événement publié. */
const cancelEvent = (event: ReadyEvent) =>
  move(ctx, event.id, "cancel", READY + 1, { reason: "Tempête sur la station" });

describe("Folie Events — annuler une soirée annule ses billets", () => {
  it("chaque billet, inscrit ou offert, est annulé avec sa soirée, et les places reviennent", async () => {
    const event = await published();
    const first = body(event, { lines: [{ ticketTypeId: event.ticketTypeId, count: 2 }] });
    await register(ctx, event.slug, first).expect(202);
    await register(ctx, event.slug, body(event)).expect(202);
    await offered(ctx, event.id, offerBody(event, [recipient(nextEmail())]));
    const [returned = ""] = await ticketIdsOf(ctx, first.requestId);
    expect(await takenInBase(ctx, event.sessionId)).toBe(4);

    await cancelEvent(event).expect(204);

    expect(await validTickets(ctx, event.sessionId)).toBe(0);
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
    const reasons = await ctx.prisma.folieEventTicket.groupBy({
      by: ["cancellationReason"],
      where: { eventId: event.id },
      _count: { _all: true },
    });
    expect(reasons).toEqual([{ cancellationReason: "event_cancelled", _count: { _all: 4 } }]);
    // Rejouée, l'annulation ne refait rien : aucune place ne revient deux fois.
    await cancelEvent(event).expect(204);
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
    await cancelTicket(ctx, returned).expect(204);
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
  });

  it("annulation et inscriptions simultanées : aucun billet valide ne survit, la jauge revient à zéro", async () => {
    const event = await published({ capacity: WAVE * 2 });
    const results = await Promise.all([
      ...Array.from({ length: WAVE }, () => register(ctx, event.slug, body(event))),
      cancelEvent(event),
      ...Array.from({ length: WAVE }, () => register(ctx, event.slug, body(event))),
    ]);
    const cancelled = results[WAVE];
    expect(cancelled?.status).toBe(204);
    const registrations = results.filter((_, i) => i !== WAVE);
    expect(registrations.every(({ status }) => status === 202 || status === 409)).toBe(true);
    expect(await validTickets(ctx, event.sessionId)).toBe(0);
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
    const late = await register(ctx, event.slug, body(event)).expect(409);
    expect(late.body).toMatchObject({ code: "folie_event.registration.closed" });
  });
});

describe("Folie Events — l'équipe annule un billet", () => {
  it("avant la séance : annulé avec son motif, la place revient à la vente", async () => {
    const event = await published({ capacity: 1 });
    const sent = body(event);
    await register(ctx, event.slug, sent).expect(202);
    const [ticketId = ""] = await ticketIdsOf(ctx, sent.requestId);
    await cancelTicket(ctx, ticketId, "Demande au téléphone").expect(204);
    await cancelTicket(ctx, ticketId, "Demande au téléphone").expect(204);
    expect(
      await ctx.prisma.folieEventTicket.findUniqueOrThrow({ where: { id: ticketId } }),
    ).toMatchObject({
      state: "cancelled",
      cancellationReason: "cancelled_by_team",
      cancellationNote: "Demande au téléphone",
    });
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
    await register(ctx, event.slug, body(event)).expect(202);
  });

  it("la séance commencée : annulé quand même, la place ne revient pas", async () => {
    const event = await published();
    const sent = body(event);
    await register(ctx, event.slug, sent).expect(202);
    const [ticketId = ""] = await ticketIdsOf(ctx, sent.requestId);
    const session = await ctx.prisma.folieEventSession.findUniqueOrThrow({
      where: { id: event.sessionId },
    });
    clock.set(new Date(session.startsAt.getTime() + MINUTE_MS));
    await cancelTicket(ctx, ticketId, "Refoulé à l'entrée").expect(204);
    expect(await validTickets(ctx, event.sessionId)).toBe(0);
    expect(await takenInBase(ctx, event.sessionId)).toBe(1);
  });

  it("un motif vide est refusé, le billet reste valide", async () => {
    const event = await published();
    const [ticketId = ""] = await offered(
      ctx,
      event.id,
      offerBody(event, [recipient(nextEmail())]),
    );
    const refused = await cancelTicket(ctx, ticketId, "  ").expect(400);
    expect(refused.body).toMatchObject({ code: "folie_event.tickets.invalid" });
    expect(await validTickets(ctx, event.sessionId)).toBe(1);
  });

  it("un billet inconnu : 404", async () => {
    await cancelTicket(ctx, "billet-inconnu").expect(404);
  });
});
