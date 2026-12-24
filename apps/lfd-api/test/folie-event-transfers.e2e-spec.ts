/**
 * **Folie Event — donner son billet** (`plan-e6.md`, § 5, lot E6.2) : proposer,
 * reprendre, accepter, par les vraies routes. Ce qui compte : le lien du
 * donneur n'ouvre jamais le billet du nouveau porteur, l'argent reste à qui a
 * payé, et la place ne bouge pas.
 */
import { addDays } from "@lfd/contracts";

import { ForgetTransferRecipientsHandler } from "../src/folie-event/ticketing/transfer/application/forget-transfer-recipients.js";
import { AccessTokens } from "../src/folie-event/ticketing/keys/domain/access-tokens.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { offerBody, offered, recipient } from "./folie-event-guests-scene.js";
import {
  linkAccount,
  paying,
  sellingEvent,
  settled,
  type Paying,
} from "./folie-event-purchases-scene.js";
import { allowBuyerRefund, askRefund, purchaseAccess } from "./folie-event-refund-wishes-scene.js";
import {
  ACCESS_HEADER,
  TICKETS,
  giveBack,
  myTickets,
  nextIp,
} from "./folie-event-registration-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import { EVENTS, PARTY_DAY, move, put, read, type ReadyEvent } from "./folie-event-seats-scene.js";

const DAY_MS = 24 * 3_600_000;
const OFFER = "/folie-event/public/transfers/offer";
const ACCEPT = "/folie-event/public/transfers/accept";
const PAUL = { name: "Paul Roy", email: "paul.roy@example.fr" };

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fe_tr"),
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
  image = await poster(ctx, 953);
  await linkAccount(ctx, arcs);
});

async function setRules(
  eventId: string,
  rules: { readonly transferAllowed: boolean; readonly transferInvitations: boolean },
): Promise<void> {
  const { version } = await read(ctx, eventId);
  await put(ctx, eventId, "transfer", { version, ...rules }).expect(204);
}

interface MyTicket {
  readonly id: string;
  readonly state: string;
  readonly qr: string | null;
  readonly transfer: unknown;
}

interface Sold {
  readonly event: ReadyEvent;
  readonly eventId: string;
  readonly sessionId: string;
  readonly buyer: Paying;
  readonly token: string;
  readonly ticketId: string;
}

async function sold(count = 1): Promise<Sold> {
  const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
  const buyer = await paying(ctx, event, count);
  await settled(ctx, buyer);
  const ticket = await ctx.prisma.folieEventTicket.findFirstOrThrow({
    where: { purchaseId: buyer.purchaseId },
    orderBy: { id: "asc" },
  });
  return {
    event,
    eventId: event.id,
    sessionId: event.sessionId,
    buyer,
    token: purchaseAccess(ctx, buyer.purchaseId),
    ticketId: ticket.id,
  };
}

function give(token: string, ticketId: string, to = PAUL) {
  return ctx
    .http()
    .post(`${TICKETS}/${ticketId}/transfer`)
    .set("x-lfc-client-ip", nextIp())
    .set(ACCESS_HEADER, token)
    .send(to);
}
function takeBack(token: string, ticketId: string) {
  return ctx
    .http()
    .delete(`${TICKETS}/${ticketId}/transfer`)
    .set("x-lfc-client-ip", nextIp())
    .set(ACCESS_HEADER, token);
}
function accept(token: string) {
  return ctx.http().post(ACCEPT).set("x-lfc-client-ip", nextIp()).set(ACCESS_HEADER, token);
}
function seen(token: string) {
  return ctx.http().get(OFFER).set("x-lfc-client-ip", nextIp()).set(ACCESS_HEADER, token);
}

/** Le lien que l'e-mail du destinataire porte. */
async function linkOf(ticketId: string): Promise<string> {
  const row = await ctx.prisma.folieEventTicketTransfer.findFirstOrThrow({
    where: { ticketId },
    orderBy: { offeredAt: "desc" },
  });
  return ctx.app.get(AccessTokens, { strict: false }).issue({ kind: "transfer", id: row.id });
}

async function ticketsOf(token: string): Promise<readonly MyTicket[]> {
  return jsonBody<{ tickets: MyTicket[] }>(await myTickets(ctx, token).expect(200)).tickets;
}

const seatsTaken = async (sessionId: string) =>
  (await ctx.prisma.folieEventSeatStock.findUniqueOrThrow({ where: { sessionId } })).taken;

describe("Folie Events — donner son billet", () => {
  it("proposé, accepté : un billet neuf au destinataire, l'ancien n'entre plus, la place et la commande ne bougent pas", async () => {
    const { token, ticketId, sessionId, buyer } = await sold();
    const before = await seatsTaken(sessionId);

    await give(token, ticketId).expect(204);
    await give(token, ticketId).expect(204);
    expect(await ticketsOf(token)).toEqual([
      expect.objectContaining({
        id: ticketId,
        state: "valid",
        transfer: { state: "offered", recipientName: PAUL.name },
      }),
    ]);

    const link = await linkOf(ticketId);
    const offer = await seen(link).expect(200);
    expect(offer.body).toMatchObject({ state: "offered", paid: true });
    expect(offer.text).not.toContain(ticketId);
    expect(await ticketsOf(link)).toEqual([]);

    await accept(link).expect(204);
    await accept(link).expect(204);

    const [given] = await ticketsOf(link);
    expect(given?.state).toBe("valid");
    expect(given?.qr).toMatch(/./u);
    const row = await ctx.prisma.folieEventTicket.findUniqueOrThrow({
      where: { id: given?.id ?? "" },
    });
    expect(row).toMatchObject({
      purchaseId: buyer.purchaseId,
      reissuedFrom: ticketId,
      holderEmail: PAUL.email,
    });
    expect(await seatsTaken(sessionId)).toBe(before);

    // Le donneur : son ancien billet, annulé ; ni l'identifiant ni le QR du neuf.
    const mine = await myTickets(ctx, token).expect(200);
    expect(jsonBody<{ tickets: MyTicket[] }>(mine).tickets).toEqual([
      expect.objectContaining({
        id: ticketId,
        state: "cancelled",
        qr: null,
        transfer: { state: "given", recipientName: PAUL.name, refundUntil: null },
      }),
    ]);
    expect(mine.text).not.toContain(row.id);
    expect(mine.text).not.toContain(row.code);

    const mails = await ctx.prisma.mailRequest.findMany({
      where: { template: { startsWith: "folie-event.t" } },
      orderBy: { template: "asc" },
    });
    expect(
      mails.filter(({ template }) => template === "folie-event.transfer-offered"),
    ).toHaveLength(1);
    expect(
      mails.filter(({ template }) => template === "folie-event.transfer-accepted"),
    ).toHaveLength(1);
  });

  it("deux acceptations au même instant : un seul billet neuf", async () => {
    const { token, ticketId } = await sold();
    await give(token, ticketId).expect(204);
    const link = await linkOf(ticketId);
    const statuses = (await Promise.all([accept(link), accept(link), accept(link)])).map(
      ({ status }) => status,
    );
    expect(statuses).toEqual([204, 204, 204]);
    expect(await ctx.prisma.folieEventTicket.count({ where: { reissuedFrom: ticketId } })).toBe(1);
  });

  it("repris : le lien ne donne plus rien, et le billet se propose à quelqu'un d'autre", async () => {
    const { token, ticketId } = await sold();
    await give(token, ticketId).expect(204);
    const link = await linkOf(ticketId);
    const other = await give(token, ticketId, { name: "Léa", email: "lea@example.fr" }).expect(409);
    expect(other.body).toMatchObject({ code: "folie_event.transfer.already_offered" });

    await takeBack(token, ticketId).expect(204);
    await takeBack(token, ticketId).expect(204);
    expect((await accept(link).expect(409)).body).toMatchObject({
      code: "folie_event.transfer.closed",
    });
    expect((await seen(link).expect(200)).body).toMatchObject({ state: "closed" });
    await give(token, ticketId, { name: "Léa", email: "lea@example.fr" }).expect(204);
  });

  it("un jeton d'une autre commande, faux, ou d'un donneur : le même 404", async () => {
    const first = await sold();
    const second = await sold();
    for (const refused of [
      await give(second.token, first.ticketId),
      await give("faux", first.ticketId),
      await takeBack(second.token, first.ticketId),
      await accept(first.token),
      await seen(first.token),
      await accept("t-faux"),
    ]) {
      expect(refused.status).toBe(404);
    }
  });

  it("l'équipe ferme la cession, une invitation ne se donne qu'avec son réglage", async () => {
    const { event, eventId, token, ticketId } = await sold();
    const [invited] = await offered(ctx, eventId, offerBody(event, [recipient("ines@example.fr")]));
    const guest = await ctx.prisma.folieEventTicket.findUniqueOrThrow({
      where: { id: invited ?? "" },
    });
    const guestToken = ctx.app
      .get(AccessTokens, { strict: false })
      .issue({ kind: "offer", id: guest.offerId ?? "" });
    expect((await give(guestToken, guest.id).expect(409)).body).toMatchObject({
      code: "folie_event.transfer.not_allowed",
    });
    await setRules(eventId, { transferAllowed: true, transferInvitations: true });
    await give(guestToken, guest.id).expect(204);
    await accept(await linkOf(guest.id)).expect(204);

    await setRules(eventId, { transferAllowed: false, transferInvitations: false });
    await give(token, ticketId).expect(409);
    expect(await ticketsOf(token)).toEqual([expect.objectContaining({ transfer: null })]);
  });

  it("le nouveau porteur ne demande pas l'argent et ne rend pas un billet payé, mais le donne à son tour", async () => {
    const { eventId, token, ticketId } = await sold();
    await allowBuyerRefund(ctx, eventId, 48);
    await give(token, ticketId).expect(204);
    const link = await linkOf(ticketId);
    await accept(link).expect(204);
    const [given] = await ticketsOf(link);
    const id = given?.id ?? "";

    expect((await askRefund(ctx, link, id).expect(409)).body).toMatchObject({
      code: "folie_event.refund_wish.given_ticket",
    });
    expect((await askRefund(ctx, token, ticketId).expect(409)).body).toMatchObject({
      code: "folie_event.refund_wish.given_away",
    });
    await giveBack(ctx, link, id).expect(409);
    await give(link, id, { name: "Léa", email: "lea@example.fr" }).expect(204);
    await accept(await linkOf(id)).expect(204);
    expect(await ticketsOf(link)).toEqual([expect.objectContaining({ state: "cancelled" })]);
  });

  it("demander son remboursement reprend le billet proposé, et le ferme à la cession", async () => {
    const { eventId, token, ticketId } = await sold();
    await allowBuyerRefund(ctx, eventId, 48);
    await give(token, ticketId).expect(204);
    const link = await linkOf(ticketId);
    await askRefund(ctx, token, ticketId).expect(204);
    await accept(link).expect(409);
    expect((await give(token, ticketId).expect(409)).body).toMatchObject({
      code: "folie_event.transfer.awaiting_refund",
    });
  });

  it("donné puis reporté : le porteur a son billet neuf, et c'est le payeur qui peut demander l'argent", async () => {
    const { event, eventId, token, ticketId, buyer } = await sold();
    await give(token, ticketId).expect(204);
    const link = await linkOf(ticketId);
    await accept(link).expect(204);

    await move(ctx, eventId, "pause", (await read(ctx, eventId)).version).expect(204);
    const view = await read(ctx, eventId);
    await ctx
      .asSub("staff-e2e")
      .post(`${EVENTS}/${eventId}/sessions/${event.sessionId}/reschedule`)
      .send({
        version: view.version,
        session: {
          day: addDays(PARTY_DAY, 7),
          startTime: "21:00",
          durationMinutes: 240,
          doorsMinutesBefore: 30,
          capacity: 10,
        },
        venueId: view.venue?.id ?? null,
      })
      .expect(204);

    const held = (await ticketsOf(link)).filter(({ state }) => state === "valid");
    expect(held).toHaveLength(1);
    const mine = await myTickets(ctx, token).expect(200);
    expect(jsonBody<{ tickets: MyTicket[] }>(mine).tickets).toEqual([
      expect.objectContaining({
        id: ticketId,
        transfer: {
          state: "given",
          recipientName: PAUL.name,
          refundUntil: addDays(PARTY_DAY, 6),
        },
      }),
    ]);
    expect(mine.text).not.toContain(held[0]?.id ?? "?");

    // Deux e-mails : le QR part au porteur, jamais au payeur.
    const mails = await ctx.prisma.mailRequest.findMany({
      where: { template: "folie-event.session-rescheduled" },
    });
    const toPayer = mails.find(({ idempotencyKey }) => idempotencyKey.endsWith(":given"));
    expect(mails).toHaveLength(2);
    const demand = await ctx.prisma.outboxMessage.findUniqueOrThrow({
      where: { key: `mail.requested:${toPayer?.idempotencyKey ?? ""}` },
    });
    expect(JSON.stringify(demand.payload)).toContain('"tickets":[]');

    await askRefund(ctx, link, held[0]?.id ?? "").expect(409);
    await askRefund(ctx, token, ticketId).expect(204);
    expect(
      await ctx.prisma.folieEventRefundWish.findMany({ where: { purchaseId: buyer.purchaseId } }),
    ).toEqual([expect.objectContaining({ ticketId: held[0]?.id, reason: "rescheduled_refund" })]);
  });

  it("trente jours après la soirée, le destinataire qui n'a pas accepté est oublié ; un autre reste", async () => {
    const { token, ticketId, sessionId } = await sold(2);
    await give(token, ticketId).expect(204);
    const second = await ctx.prisma.folieEventTicket.findFirstOrThrow({
      where: { sessionId, state: "valid", id: { not: ticketId } },
    });
    await give(token, second.id, { name: "Léa", email: "lea@example.fr" }).expect(204);
    await accept(await linkOf(second.id)).expect(204);
    const { startsAt } = await ctx.prisma.folieEventSession.findUniqueOrThrow({
      where: { id: sessionId },
    });

    const sweep = () => ctx.app.get(ForgetTransferRecipientsHandler, { strict: false }).execute();
    clock.set(new Date(startsAt.getTime() + 30 * DAY_MS));
    expect(await sweep()).toBe(0);
    clock.set(new Date(startsAt.getTime() + 30 * DAY_MS + 1));
    expect(await sweep()).toBe(1);
    expect(await sweep()).toBe(0);
    const rows = await ctx.prisma.folieEventTicketTransfer.findMany({
      orderBy: { offeredAt: "asc" },
    });
    expect(rows.map(({ state, recipientEmail }) => [state, recipientEmail]).sort()).toEqual([
      ["accepted", "lea@example.fr"],
      ["closed", null],
    ]);
  });
});
