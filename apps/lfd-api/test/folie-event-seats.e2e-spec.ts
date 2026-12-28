/**
 * E2E de **la jauge** de Folie Event (`plan-e2.md`, lot E2.1, § 5.1 et § 7) :
 * les places se prennent par une écriture conditionnelle, jamais au-delà de la
 * capacité ni d'un quota, même sous des prises simultanées ; le programme
 * refuse de retirer un événement, d'enlever un tarif ou de baisser un quota
 * sous ce qui est pris ; `TakenSeats` tient le mur entre sociétés.
 *
 * Seul le vrai Postgres prouve la concurrence et les verrous.
 */
import { OpenSessions } from "../src/folie-event/programme/channels/index.js";
import { TakenSeats } from "../src/folie-event/ticketing/channels/index.js";
import { SeatStock } from "../src/folie-event/ticketing/seats/domain/ports/seat-stock.js";
import { SeatClaim, SeatReturn } from "../src/folie-event/ticketing/seats/domain/seat-claim.js";
import {
  SeatsOverReturnedError,
  SessionFullError,
  TicketTypeSoldOutError,
} from "../src/folie-event/ticketing/seats/domain/seat-errors.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { eventScene, poster } from "./folie-event-scene.js";
import {
  READY,
  move,
  put,
  read,
  readyEvent,
  takeSeats,
  takenInBase,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";

const CROWD = 100;
const CAPACITY = 50;
/** Le temps de laisser un geste de l'équipe buter sur le verrou partagé. */
const LOCK_WAIT_MS = 300;

let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  image = await poster(ctx, 932);
});

async function publishedEvent(options = {}): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, arcs, image, options);
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

const rejections = (results: readonly PromiseSettledResult<void>[]): readonly unknown[] =>
  results.flatMap((result): unknown[] => (result.status === "rejected" ? [result.reason] : []));

describe("Folie Events — la jauge", () => {
  it(`${String(CROWD)} prises simultanées pour ${String(CAPACITY)} places : jamais une de plus`, async () => {
    const { sessionId } = await publishedEvent({ capacity: CAPACITY });
    const results = await Promise.allSettled(
      Array.from({ length: CROWD }, () => takeSeats(ctx, sessionId)),
    );
    const refused = rejections(results);
    expect(refused.every((reason) => reason instanceof SessionFullError)).toBe(true);
    expect(results.length - refused.length).toBe(CAPACITY);
    expect(await takenInBase(ctx, sessionId)).toBe(CAPACITY);
  });

  it("le quota d'un tarif tient, et un refus n'a rien pris à la séance", async () => {
    const quota = 30;
    const { sessionId, ticketTypeId } = await publishedEvent({ capacity: CAPACITY, quota });
    const results = await Promise.allSettled(
      Array.from({ length: 40 }, () => takeSeats(ctx, sessionId)),
    );
    const refused = rejections(results);
    expect(refused.every((reason) => reason instanceof TicketTypeSoldOutError)).toBe(true);
    expect(refused).toHaveLength(10);
    expect(await takenInBase(ctx, sessionId)).toBe(quota);
    const typed = await ctx.prisma.folieEventTicketTypeStock.findUnique({
      where: { ticketTypeId },
    });
    expect(typed?.taken).toBe(quota);
  });

  it("rendre des places les remet en vente, une fois seulement", async () => {
    const { sessionId, ticketTypeId } = await publishedEvent({ capacity: 3 });
    await takeSeats(ctx, sessionId, 3);
    await expect(takeSeats(ctx, sessionId)).rejects.toThrow(SessionFullError);
    const stock = ctx.app.get(SeatStock, { strict: false });
    const giveBack = (count: number) =>
      ctx.app
        .get(UnitOfWork)
        .run(() =>
          stock.giveBack(
            SeatReturn.of({ legalEntityId: arcs, sessionId, lines: [{ ticketTypeId, count }] }),
          ),
        );
    await giveBack(2);
    expect(await takenInBase(ctx, sessionId)).toBe(1);
    await expect(giveBack(2)).rejects.toThrow(SeatsOverReturnedError);
    expect(await takenInBase(ctx, sessionId)).toBe(1);
    await takeSeats(ctx, sessionId, 2);
    expect(await takenInBase(ctx, sessionId)).toBe(3);
  });

  it("les places prises se lisent derrière le mur de la société", async () => {
    const { id, sessionId, ticketTypeId } = await publishedEvent();
    await takeSeats(ctx, sessionId, 4);
    const taken = ctx.app.get(TakenSeats, { strict: false });
    const mine = await taken.of([id], [arcs]);
    expect(mine.bySession.get(sessionId)).toBe(4);
    expect(mine.byTicketType.get(ticketTypeId)).toBe(4);
    const theirs = await taken.of([id], [isere]);
    expect(theirs.bySession.size + theirs.byTicketType.size).toBe(0);
  });
});

describe("Folie Events — ce que le programme refuse quand des places sont prises (§ 7)", () => {
  it("ne repasse pas en brouillon, se suspend, et s'annule", async () => {
    const { id, sessionId } = await publishedEvent();
    await takeSeats(ctx, sessionId, 2);
    const refusal = await move(ctx, id, "withdraw", READY + 1).expect(409);
    expect(refusal.text).toContain("2 places prises");
    expect(refusal.text).toContain("Suspendez");
    await move(ctx, id, "pause", READY + 1).expect(204);
    await move(ctx, id, "withdraw", READY + 2).expect(409);
    await move(ctx, id, "cancel", READY + 2, { reason: "Tempête" }).expect(204);
    expect((await read(ctx, id)).status).toBe("cancelled");
  });

  it("n'enlève pas un tarif qui a des places, et ne baisse pas son quota dessous", async () => {
    const { id, sessionId, ticketTypeId } = await publishedEvent({ quota: 40 });
    await takeSeats(ctx, sessionId, 5);
    await put(ctx, id, "ticket-types", { version: READY + 1, ticketTypes: [] }).expect(409);
    const line = {
      id: ticketTypeId,
      name: { fr: "Entrée libre" },
      priceCents: 0,
      maxPerOrder: 6,
      salesOpenAt: null,
      salesCloseAt: null,
    };
    const lower = await put(ctx, id, "ticket-types", {
      version: READY + 1,
      ticketTypes: [{ ...line, quota: 4 }],
    }).expect(409);
    expect(lower.text).toContain("« Entrée libre »");
    expect(lower.text).toContain("5 places prises");
    await put(ctx, id, "ticket-types", {
      version: READY + 1,
      ticketTypes: [{ ...line, quota: 5 }],
    }).expect(204);
  });

  it("retirer pendant qu'on prend des places : jamais un brouillon avec des places", async () => {
    const { id, sessionId } = await publishedEvent();
    const gestures: Promise<number>[] = [];
    await takeSeatsWhile(sessionId, () => {
      gestures.push(move(ctx, id, "withdraw", READY + 1).then((response) => response.status));
    });
    expect(await Promise.all(gestures)).toEqual([409]);
    expect((await read(ctx, id)).status).toBe("published");
    expect(await takenInBase(ctx, sessionId)).toBe(1);
  });
});

/**
 * Prend une place en laissant, pendant la prise, un geste de l'équipe partir
 * contre le même événement : il attend le verrou partagé, puis lit les places.
 */
async function takeSeatsWhile(sessionId: string, gesture: () => void): Promise<void> {
  const sessions = ctx.app.get(OpenSessions, { strict: false });
  const stock = ctx.app.get(SeatStock, { strict: false });
  await ctx.app.get(UnitOfWork).run(async () => {
    const open = await sessions.of(sessionId);
    if (open === null) {
      throw new RangeError("séance inconnue");
    }
    gesture();
    await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_MS));
    const [type] = open.ticketTypes;
    if (type === undefined) {
      throw new RangeError("aucun tarif");
    }
    await stock.take(
      SeatClaim.of({
        legalEntityId: open.legalEntityId,
        eventId: open.eventId,
        sessionId,
        capacity: open.session.capacity,
        lines: [{ ticketTypeId: type.id, quota: type.quota, count: 1 }],
      }),
    );
  });
}
