/**
 * **Folie Event — mettre son billet en vente** (`plan-e6.md`, § 6.2, lot E6.3),
 * par les vraies routes : mettre en vente, retirer, fermer à l'heure. Ce qui
 * compte : le billet reste au vendeur, il n'est jamais à la fois en vente et
 * ailleurs, et ce qu'on lui a promis ne change pas.
 */
import type { SetFolieEventResalePayload } from "@lfd/backoffice-contracts";
import type { FolieEventPublicTicketsView } from "@lfd/folie-event-contracts";
import { addDays } from "@lfd/contracts";

import { CloseEndedListingsHandler } from "../src/folie-event/ticketing/resale/application/close-ended-listings.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { cancelTicket } from "./folie-event-guests-scene.js";
import {
  linkAccount,
  owed,
  paying,
  PRICE_CENTS,
  sellingEvent,
  settled,
} from "./folie-event-purchases-scene.js";
import { allowBuyerRefund, askRefund, purchaseAccess } from "./folie-event-refund-wishes-scene.js";
import { ACCESS_HEADER, TICKETS, myTickets, nextIp } from "./folie-event-registration-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import {
  EVENTS,
  PARTY_DAY,
  move,
  put,
  read,
  takenInBase,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const MINUTE_MS = 60_000;
const PAUL = { name: "Paul Roy", email: "paul.roy@example.fr" };
const AT_PAID_PRICE = {
  price: "paid",
  opens: "sold_out",
  closesMinutesBefore: 120,
  feeCents: 0,
} as const;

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
  image = await poster(ctx, 957);
  await linkAccount(ctx, arcs);
});

async function setResale(
  eventId: string,
  over: Partial<Omit<SetFolieEventResalePayload, "version">> = {},
): Promise<void> {
  const { version } = await read(ctx, eventId);
  await put(ctx, eventId, "resale", { version, ...AT_PAID_PRICE, ...over }).expect(204);
}

interface Sold {
  readonly event: ReadyEvent;
  readonly purchaseId: string;
  readonly token: string;
  readonly ticketId: string;
}

async function sold(resale: Parameters<typeof setResale>[1] | null = {}): Promise<Sold> {
  const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
  if (resale !== null) {
    await setResale(event.id, resale);
  }
  const buyer = await paying(ctx, event, 1);
  await settled(ctx, buyer);
  const ticket = await ctx.prisma.folieEventTicket.findFirstOrThrow({
    where: { purchaseId: buyer.purchaseId },
  });
  const { purchaseId } = buyer;
  return { event, purchaseId, token: purchaseAccess(ctx, purchaseId), ticketId: ticket.id };
}

function list(token: string, ticketId: string, askedCents: number | null = null) {
  return ctx
    .http()
    .post(`${TICKETS}/${ticketId}/resale`)
    .set("x-lfc-client-ip", nextIp())
    .set(ACCESS_HEADER, token)
    .send({ askedCents });
}
function withdraw(token: string, ticketId: string) {
  return ctx
    .http()
    .delete(`${TICKETS}/${ticketId}/resale`)
    .set("x-lfc-client-ip", nextIp())
    .set(ACCESS_HEADER, token);
}
function give(token: string, ticketId: string) {
  return ctx
    .http()
    .post(`${TICKETS}/${ticketId}/transfer`)
    .set("x-lfc-client-ip", nextIp())
    .set(ACCESS_HEADER, token)
    .send(PAUL);
}

async function mine(token: string) {
  const [ticket] = jsonBody<FolieEventPublicTicketsView>(
    await myTickets(ctx, token).expect(200),
  ).tickets;
  return ticket;
}

async function states(ticketId: string): Promise<readonly string[]> {
  const rows = await ctx.prisma.folieEventResaleListing.findMany({
    where: { ticketId },
    orderBy: [{ listedAt: "asc" }, { id: "asc" }],
  });
  return rows.map(({ state }) => state);
}

const sweep = () => ctx.app.get(CloseEndedListingsHandler, { strict: false }).execute();

describe("Folie Events — mettre son billet en vente", () => {
  it("fermée par défaut ; ouverte, le billet se met en vente, garde son QR, et se retire", async () => {
    const { event, token, ticketId } = await sold(null);
    expect((await mine(token))?.resale).toBeNull();
    expect((await list(token, ticketId).expect(409)).body).toMatchObject({
      code: "folie_event.resale.closed",
    });

    await setResale(event.id, { feeCents: 200 });
    expect((await mine(token))?.resale).toMatchObject({
      state: "allowed",
      terms: { price: "paid", paidCents: PRICE_CENTS, receivesCents: PRICE_CENTS - 200 },
    });
    await list(token, ticketId).expect(204);
    await list(token, ticketId).expect(204);
    const listed = await mine(token);
    expect(listed).toMatchObject({ state: "valid", transfer: null, resale: { state: "listed" } });
    expect(listed?.qr).toMatch(/./u);
    expect(await takenInBase(ctx, event.sessionId)).toBe(await owed(ctx, event.sessionId));

    await withdraw(token, ticketId).expect(204);
    await withdraw(token, ticketId).expect(204);
    expect(await mine(token)).toMatchObject({
      transfer: { state: "allowed" },
      resale: { state: "allowed" },
    });
    expect(await states(ticketId)).toEqual(["withdrawn"]);
  });

  it("au prix du vendeur : au plus le prix payé, et un autre prix demande de retirer d'abord", async () => {
    const { token, ticketId } = await sold({ price: "seller" });
    for (const asked of [null, 0, PRICE_CENTS + 1]) {
      expect((await list(token, ticketId, asked).expect(400)).body).toMatchObject({
        code: "folie_event.resale.invalid_price",
      });
    }
    await list(token, ticketId, 1_000).expect(204);
    expect((await list(token, ticketId, 1_100).expect(409)).body).toMatchObject({
      code: "folie_event.resale.already_listed",
    });
    expect((await mine(token))?.resale).toMatchObject({ askedCents: 1_000 });
  });

  it("trois fois au même instant : une seule annonce", async () => {
    const { token, ticketId } = await sold();
    const sent = await Promise.all([1, 2, 3].map(() => list(token, ticketId)));
    expect(sent.map(({ status }) => status)).toEqual([204, 204, 204]);
    expect(await states(ticketId)).toEqual(["listed"]);
  });

  it("vendre et donner au même instant : un seul des deux passe", async () => {
    const { token, ticketId } = await sold();
    const sent = await Promise.all([list(token, ticketId), give(token, ticketId)]);
    expect(sent.map(({ status }) => status).sort()).toEqual([204, 409]);
    const offers = await ctx.prisma.folieEventTicketTransfer.count({
      where: { ticketId, state: "offered" },
    });
    expect(offers + (await states(ticketId)).length).toBe(1);
  });

  it("en vente, il ne se donne pas et ne se rembourse pas ; et l'inverse", async () => {
    const { event, token, ticketId } = await sold();
    await allowBuyerRefund(ctx, event.id, 48);
    await list(token, ticketId).expect(204);
    for (const refused of [await give(token, ticketId), await askRefund(ctx, token, ticketId)]) {
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: "folie_event.resale.ticket_for_sale" });
    }
    await withdraw(token, ticketId).expect(204);
    await give(token, ticketId).expect(204);
    expect((await list(token, ticketId).expect(409)).body).toMatchObject({
      code: "folie_event.resale.offered_to_someone",
    });
    expect((await mine(token))?.resale).toBeNull();
    await askRefund(ctx, token, ticketId).expect(204);
    expect((await list(token, ticketId).expect(409)).body).toMatchObject({
      code: "folie_event.resale.awaiting_refund",
    });
  });

  it("un jeton faux ou d'une autre commande : le même 404", async () => {
    const first = await sold();
    const second = await sold();
    for (const refused of [
      await list("faux", first.ticketId),
      await list(second.token, first.ticketId),
      await withdraw(second.token, first.ticketId),
    ]) {
      expect(refused.status).toBe(404);
    }
  });

  it("un tarif caché ne se revend pas", async () => {
    const { event, token, ticketId } = await sold();
    await ctx.prisma.folieEventTicketType.update({
      where: { id: event.ticketTypeId },
      data: { hidden: true },
    });
    expect((await mine(token))?.resale).toBeNull();
    expect((await list(token, ticketId).expect(409)).body).toMatchObject({
      code: "folie_event.resale.not_resellable",
    });
  });
});

describe("Folie Events — la fin d'une annonce", () => {
  it("à l'heure dite, elle ne retient plus rien, et le balayage la ferme", async () => {
    const { event, token, ticketId } = await sold();
    await list(token, ticketId).expect(204);
    const { doorsAt } = await ctx.prisma.folieEventSession.findUniqueOrThrow({
      where: { id: event.sessionId },
    });
    const closes = doorsAt.getTime() - 120 * MINUTE_MS;

    clock.set(new Date(closes - 1));
    expect(await sweep()).toBe(0);
    clock.set(new Date(closes));
    expect((await mine(token))?.resale).toBeNull();
    await give(token, ticketId).expect(204);
    expect(await states(ticketId)).toEqual(["closed"]);
    expect(await sweep()).toBe(0);
  });

  it("l'équipe change ses frais : l'annonce garde les siens ; elle ferme la revente : l'annonce finit", async () => {
    const { event, token, ticketId } = await sold();
    await list(token, ticketId).expect(204);
    await setResale(event.id, { feeCents: 300 });
    expect((await mine(token))?.resale).toMatchObject({ terms: { feeCents: 0 } });
    await setResale(event.id, { price: null });
    expect(await sweep()).toBe(1);
    expect(await states(ticketId)).toEqual(["closed"]);
  });

  it("l'équipe annule ou rembourse un billet en vente : l'annonce finit avec lui, la place revient une fois", async () => {
    const cancelled = await sold();
    await list(cancelled.token, cancelled.ticketId).expect(204);
    await cancelTicket(ctx, cancelled.ticketId).expect(204);
    expect(await states(cancelled.ticketId)).toEqual(["closed"]);
    expect(await takenInBase(ctx, cancelled.event.sessionId)).toBe(0);

    const refunded = await sold();
    await list(refunded.token, refunded.ticketId).expect(204);
    await ctx
      .asSub("staff-e2e")
      .post(`/folie-event/admin/purchases/${refunded.purchaseId}/refunds`)
      .set(INTENT_KEY, freshIntent())
      .send({ ticketIds: [refunded.ticketId] })
      .expect(204);
    expect(await states(refunded.ticketId)).toEqual(["closed"]);
    expect(await takenInBase(ctx, refunded.event.sessionId)).toBe(0);
  });

  it("la soirée annulée ferme toutes les annonces, avant même les remboursements", async () => {
    const { event, token, ticketId } = await sold();
    await list(token, ticketId).expect(204);
    const { version } = await read(ctx, event.id);
    await ctx
      .asSub("staff-e2e")
      .post(`${EVENTS}/${event.id}/paid-cancellation`)
      .send({ version, reason: "Tempête", purchases: 1, amountCents: PRICE_CENTS })
      .expect(204);
    expect(await states(ticketId)).toEqual(["closed"]);
  });

  it("la soirée reportée : l'annonce finit, le billet neuf se remet en vente", async () => {
    const { event, token, ticketId } = await sold();
    await list(token, ticketId).expect(204);
    await move(ctx, event.id, "pause", (await read(ctx, event.id)).version).expect(204);
    const view = await read(ctx, event.id);
    await ctx
      .asSub("staff-e2e")
      .post(`${EVENTS}/${event.id}/sessions/${event.sessionId}/reschedule`)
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
    expect(await states(ticketId)).toEqual(["closed"]);
    const fresh = await ctx.prisma.folieEventTicket.findFirstOrThrow({
      where: { reissuedFrom: ticketId },
    });
    await list(token, fresh.id).expect(204);
  });

  it("en base : ni l'effacement, ni la reprise, ni un billet que son acheteur ne tient plus", async () => {
    const { token, ticketId } = await sold();
    await list(token, ticketId).expect(204);
    const row = await ctx.prisma.folieEventResaleListing.findFirstOrThrow({ where: { ticketId } });
    const { prisma } = ctx;
    await expect(prisma.folieEventResaleListing.delete({ where: { id: row.id } })).rejects.toThrow(
      /ne se supprime pas/u,
    );
    await expect(
      prisma.folieEventResaleListing.update({ where: { id: row.id }, data: { feeCents: 1 } }),
    ).rejects.toThrow(/ne change pas/u);
    await withdraw(token, ticketId).expect(204);
    await expect(
      prisma.folieEventResaleListing.update({
        where: { id: row.id },
        data: { state: "listed", settledAt: null },
      }),
    ).rejects.toThrow(/déjà tranchée/u);
    await cancelTicket(ctx, ticketId).expect(204);
    await expect(
      prisma.folieEventResaleListing.create({ data: { ...row, id: "rl_autre" } }),
    ).rejects.toThrow(/seul un billet valide/u);
  });
});
