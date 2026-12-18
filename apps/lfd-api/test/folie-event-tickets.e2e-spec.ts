/**
 * E2E de **mes billets** et de **rendre un billet** de Folie Event
 * (`plan-e2.md`, lot E2.2, § 5.1, § 5.2 et § 8.1) : le jeton dans l'en-tête
 * ouvre les billets de son inscription et rien d'autre ; un jeton faux et le
 * billet d'une autre inscription répondent le même 404 ; rendre un billet
 * rend sa place une fois, même sous des gestes croisés ; les billets valides
 * et le compteur de la jauge restent d'accord.
 */
import type { FolieEventPublicTicketsView } from "../src/folie-event/ticketing/tickets/application/ticket.views.js";
import { TicketSigner } from "../src/folie-event/ticketing/keys/domain/ticket-signer.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  accessOf,
  body,
  giveBack,
  myTickets,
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
const WAVE = 20;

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
  image = await poster(ctx, 935);
});

async function published(options = {}): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, arcs, image, options);
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

/** Une inscription de `count` places : son jeton et ses billets. */
async function registered(event: ReadyEvent, count = 1) {
  const sent = body(event, { lines: [{ ticketTypeId: event.ticketTypeId, count }] });
  await register(ctx, event.slug, sent).expect(202);
  return {
    token: await accessOf(ctx, sent.requestId),
    ticketIds: await ticketIdsOf(ctx, sent.requestId),
  };
}

describe("Folie Event — mes billets", () => {
  it("le jeton ouvre ses billets, chacun avec un QR signé, et rien de personnel d'autre", async () => {
    const event = await published();
    const { token, ticketIds } = await registered(event, 2);
    const response = await myTickets(ctx, token).expect(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    const view = jsonBody<FolieEventPublicTicketsView>(response);
    expect(view.tickets.map(({ id }) => id).sort()).toEqual([...ticketIds].sort());
    const signer = ctx.app.get(TicketSigner, { strict: false });
    for (const ticket of view.tickets) {
      expect(ticket.qr === null ? null : signer.verify(ticket.qr)).toBe(ticket.id);
    }
    expect(response.text).not.toMatch(/@|EV-\d|legalEntityId/u);
    expect(response.text).not.toContain(arcs);
  });

  it("un jeton faux, absent, ou celui d'une autre inscription : le même 404", async () => {
    const event = await published();
    const mine = await registered(event);
    const other = await registered(event);
    const forged = `${mine.token.split(".")[0] ?? ""}.faux`;
    const notFound = await myTickets(ctx, forged).expect(404);
    await ctx.http().get("/folie-event/public/tickets").expect(404);
    const foreign = await giveBack(ctx, mine.token, other.ticketIds[0] ?? "").expect(404);
    const said = (response: typeof foreign) => {
      const { requestId: _trace, ...rest } = jsonBody<{ requestId: string }>(response);
      return rest;
    };
    expect(said(foreign)).toEqual(said(notFound));
    expect(await validTickets(ctx, event.sessionId)).toBe(2);
  });
});

describe("Folie Event — rendre un billet", () => {
  it("la place revient à la vente, une fois : refait, il ne fait rien", async () => {
    const event = await published({ capacity: 2 });
    const { token, ticketIds } = await registered(event, 2);
    const [first = ""] = ticketIds;
    await Promise.all([
      giveBack(ctx, token, first).expect(204),
      giveBack(ctx, token, first).expect(204),
    ]);
    expect(await takenInBase(ctx, event.sessionId)).toBe(1);
    const view = jsonBody<FolieEventPublicTicketsView>(await myTickets(ctx, token).expect(200));
    expect(view.tickets.find(({ id }) => id === first)).toMatchObject({
      state: "cancelled",
      qr: null,
    });
    await register(ctx, event.slug, body(event)).expect(202);
    await register(ctx, event.slug, body(event)).expect(409);
  });

  it("refusé dès le début de la séance", async () => {
    const event = await published();
    const { token, ticketIds } = await registered(event);
    const session = await ctx.prisma.folieEventSession.findUniqueOrThrow({
      where: { id: event.sessionId },
    });
    clock.set(new Date(session.startsAt.getTime() + MINUTE_MS));
    const refused = await giveBack(ctx, token, ticketIds[0] ?? "").expect(409);
    expect(refused.body).toMatchObject({ code: "folie_event.tickets.session_started" });
    expect(await takenInBase(ctx, event.sessionId)).toBe(1);
  });

  it("rendre pendant que d'autres s'inscrivent : le compteur égale les billets valides", async () => {
    const event = await published({ capacity: WAVE });
    const holders = await Promise.all(Array.from({ length: WAVE }, () => registered(event)));
    expect(await takenInBase(ctx, event.sessionId)).toBe(WAVE);
    const results = await Promise.all([
      ...holders.map(({ token, ticketIds }) => giveBack(ctx, token, ticketIds[0] ?? "")),
      ...holders.map(() => register(ctx, event.slug, body(event))),
    ]);
    expect(results.slice(0, WAVE).every(({ status }) => status === 204)).toBe(true);
    expect(results.slice(WAVE).every(({ status }) => status === 202 || status === 409)).toBe(true);
    const valid = await validTickets(ctx, event.sessionId);
    expect(valid).toBeLessThanOrEqual(WAVE);
    expect(await takenInBase(ctx, event.sessionId)).toBe(valid);
  });
});
