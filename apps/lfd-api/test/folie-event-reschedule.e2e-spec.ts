/**
 * **Folie Event — reporter une séance** (`plan-e5.md`, § 6.3, § 12.2 q5 et
 * q7, § 12.5, lot E5.3b), sur le vrai Postgres : vente fermée, aucun paiement
 * en cours ; chaque billet valide reporté, un neuf sur la nouvelle séance ; les
 * places passent d'une séance à l'autre, `sold` ne bouge pas ; le billet offert
 * réémis garde son offre ; l'acheteur demande son remboursement jusqu'à la
 * veille, l'équipe le valide sous le motif du report.
 */
import { addDays } from "@lfd/contracts";

import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { offerBody, offered, recipient, reportOf } from "./folie-event-guests-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import { linkAccount, paying, sellingEvent, settled } from "./folie-event-purchases-scene.js";
import { askRefund, enter, purchaseAccess } from "./folie-event-refund-wishes-scene.js";
import {
  EVENTS,
  PARTY_DAY,
  move,
  read,
  takenInBase,
  venue,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fe_rs"),
    ],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  ({ arcs } = await eventScene(ctx));
  image = await poster(ctx, 941);
  await linkAccount(ctx, arcs);
});

const admin = () => ctx.asSub("staff-e2e");

/** Une semaine après la date d'origine, à 21 h : toujours à venir. */
const NEW_DAY = addDays(PARTY_DAY, 7);

async function pause(eventId: string): Promise<void> {
  await move(ctx, eventId, "pause", (await read(ctx, eventId)).version).expect(204);
}

async function reschedule(
  event: ReadyEvent,
  status: number,
  over: { readonly capacity?: number; readonly venueId?: string } = {},
) {
  const view = await read(ctx, event.id);
  return admin()
    .post(`${EVENTS}/${event.id}/sessions/${event.sessionId}/reschedule`)
    .send({
      version: view.version,
      session: {
        day: NEW_DAY,
        startTime: "21:00",
        durationMinutes: 240,
        doorsMinutesBefore: 30,
        capacity: over.capacity ?? 10,
      },
      venueId: over.venueId ?? view.venue?.id ?? null,
    })
    .expect(status);
}

function ticketsOf(sessionId: string) {
  return ctx.prisma.folieEventTicket.findMany({ where: { sessionId }, orderBy: { id: "asc" } });
}

describe("Folie Events — le report d'une séance", () => {
  it("refusé tant qu'un paiement est en cours ; accepté après : billets réémis, places déplacées, sold intact", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const [offerTicket] = await offered(
      ctx,
      event.id,
      offerBody(event, [recipient("lea@example.fr")]),
    );
    const first = await paying(ctx, event, 2);
    await settled(ctx, first);
    const second = await paying(ctx, event, 1);
    await pause(event.id);
    const doorBefore = await ctx.prisma.folieEventTicket.aggregate({
      where: { sessionId: event.sessionId },
      _max: { doorRev: true },
    });

    const refused = await reschedule(event, 409);
    expect(refused.body).toMatchObject({ code: "folie_event.reschedule.payments_in_flight" });
    expect(await ticketsOf(event.sessionId)).toHaveLength(3);

    await settled(ctx, second);
    const tooSmall = await reschedule(event, 409, { capacity: 3 });
    expect(tooSmall.body).toMatchObject({ code: "folie_event.reschedule.capacity_below_tickets" });
    await reschedule(event, 204);

    const view = await read(ctx, event.id);
    const [moved] = view.sessions;
    if (moved === undefined) throw new RangeError("une séance attendue");
    expect(view.sessions).toHaveLength(1);
    expect(moved.id).not.toBe(event.sessionId);
    const archived = await ctx.prisma.folieEventSession.findUniqueOrThrow({
      where: { id: event.sessionId },
    });
    expect(archived.archivedAt).not.toBeNull();
    expect(
      (await ctx.prisma.folieEventSession.findUniqueOrThrow({ where: { id: moved.id } }))
        .rescheduledFrom,
    ).toBe(event.sessionId);

    const before = await ticketsOf(event.sessionId);
    const after = await ticketsOf(moved.id);
    expect(before.map(({ state, cancellationReason }) => [state, cancellationReason])).toEqual(
      before.map(() => ["cancelled", "rescheduled"]),
    );
    expect(after).toHaveLength(4);
    expect(after.every(({ state }) => state === "valid")).toBe(true);
    expect(new Set(after.map(({ reissuedFrom }) => reissuedFrom))).toEqual(
      new Set(before.map(({ id }) => id)),
    );
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
    expect(await takenInBase(ctx, moved.id)).toBe(4);
    const stock = await ctx.prisma.folieEventTicketTypeStock.findUniqueOrThrow({
      where: { ticketTypeId: event.ticketTypeId },
    });
    expect(stock).toMatchObject({ taken: 4, sold: 3 });
    const doorAfter = Math.min(...before.map(({ doorRev }) => Number(doorRev)));
    expect(doorAfter).toBeGreaterThan(Number(doorBefore._max.doorRev ?? 0));
    expect(after.every(({ doorRev }) => doorRev > 0n)).toBe(true);

    const reissuedOffer = after.find(({ reissuedFrom }) => reissuedFrom === offerTicket);
    expect(reissuedOffer).toMatchObject({ offerId: null, printMention: "invitation" });
    expect(reissuedOffer?.reissuedOfferId).not.toBeNull();
    expect(await reportOf(ctx, event.id)).toMatchObject({
      offered: { count: 1 },
      cancelledCount: 0,
    });

    const mails = await ctx.prisma.mailRequest.findMany({
      where: { template: "folie-event.session-rescheduled" },
    });
    expect(mails).toHaveLength(3);

    // Rejoué : la séance est déjà reportée, rien de plus.
    await admin()
      .post(`${EVENTS}/${event.id}/sessions/${event.sessionId}/reschedule`)
      .send({
        version: (await read(ctx, event.id)).version,
        session: {
          day: NEW_DAY,
          startTime: "21:00",
          durationMinutes: 240,
          doorsMinutesBefore: 30,
          capacity: 10,
        },
        venueId: view.venue?.id ?? null,
      })
      .expect(204);
    expect(await ticketsOf(moved.id)).toHaveLength(4);
  });

  it("vente ouverte, ou un billet entré : refusé ; le lieu change avec la seule séance", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paying(ctx, event, 1);
    await settled(ctx, buyer);

    const open = await reschedule(event, 409);
    expect(open.body).toMatchObject({ code: "folie_event.session.reschedule_sale_open" });

    await pause(event.id);
    const [ticket] = await ticketsOf(event.sessionId);
    if (ticket === undefined) throw new RangeError("un billet attendu");
    await enter(ctx, arcs, ticket.id, clock.now());
    const entered = await reschedule(event, 409);
    expect(entered.body).toMatchObject({ code: "folie_event.reschedule.tickets_entered" });

    const other = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    await pause(other.id);
    const hall = await venue(ctx, arcs);
    await reschedule(other, 204, { venueId: hall });
    expect((await read(ctx, other.id)).venue?.id).toBe(hall);
  });

  it("l'acheteur demande son remboursement après le report ; l'équipe le rend sous le motif du report", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paying(ctx, event, 2);
    await settled(ctx, buyer);
    const token = purchaseAccess(ctx, buyer.purchaseId);
    const [oldTicket] = await ticketsOf(event.sessionId);
    if (oldTicket === undefined) throw new RangeError("un billet attendu");
    // Une demande ordinaire en attente : refusée, l'événement n'accorde aucun délai.
    await askRefund(ctx, token, oldTicket.id).expect(409);
    await pause(event.id);
    await reschedule(event, 204);

    const [reissued] = await ctx.prisma.folieEventTicket.findMany({
      where: { reissuedFrom: oldTicket.id },
    });
    if (reissued === undefined) throw new RangeError("un réémis attendu");
    await askRefund(ctx, token, oldTicket.id).expect(409);
    await askRefund(ctx, token, reissued.id).expect(204);

    const wishes = jsonBody<{ id: string; willLapse: unknown }[]>(
      await admin().get(`/folie-event/admin/events/${event.id}/refund-wishes`).expect(200),
    );
    expect(wishes).toEqual([expect.objectContaining({ willLapse: null })]);
    await admin()
      .post("/folie-event/admin/refund-wishes/validate")
      .set(INTENT_KEY, freshIntent())
      .send({ wishIds: wishes.map(({ id }) => id) })
      .expect(204);

    const decision = await ctx.prisma.folieEventRefundDecision.findFirstOrThrow({
      where: { purchaseId: buyer.purchaseId, legalEntityId: arcs },
      include: { lines: true },
    });
    expect(decision).toMatchObject({ reason: "rescheduled_refund", scope: "tickets" });
    expect(decision.lines.map(({ ticketId }) => ticketId)).toEqual([reissued.id]);
  });
});
