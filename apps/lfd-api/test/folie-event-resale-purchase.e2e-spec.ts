/**
 * **Folie Event — acheter un billet en revente** (`plan-e6.md`, § 6.3 à § 6.5,
 * lot E6.4), par les vraies routes et le vrai SQL. Ce qui compte : une place
 * revendue reste une seule place, l'ancien billet ne meurt que payé, et le
 * vendeur est remboursé une fois, du montant promis.
 */
import type {
  FolieEventDashboardView,
  FolieEventGuestsPageView,
  FolieEventRefundDueView,
  FolieEventReportView,
  FolieEventResalesPageView,
  FolieEventSalesCurveView,
  SetFolieEventResalePayload,
} from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import type {
  FolieEventLiveSaleView,
  FolieEventPublicTicketsView,
} from "@lfd/folie-event-contracts";

import { PurchaseRefunds } from "../src/folie-event/ticketing/refunds/application/purchase-refunds.js";
import { ResaleRefunds } from "../src/folie-event/ticketing/resale/application/resale-refunds.js";
import { OutboxRelay } from "../src/platform/outbox/outbox-relay.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { PAUL_SUB, cancelTicket, hirePaul } from "./folie-event-guests-scene.js";
import {
  HOLD_MINUTES,
  linkAccount,
  opened,
  owed,
  pastPaying,
  pay,
  paying,
  PRICE_CENTS,
  SECRET_HEADER,
  SELECTIONS,
  sellingEvent,
  settled,
  sweep,
  type Opened,
  type Paying,
} from "./folie-event-purchases-scene.js";
import { enter, purchaseAccess } from "./folie-event-refund-wishes-scene.js";
import { ACCESS_HEADER, TICKETS, myTickets, nextIp } from "./folie-event-registration-scene.js";
import { EVENT_ROOT, MARIE_SUB, eventScene, poster } from "./folie-event-scene.js";
import {
  EVENTS,
  PUBLIC,
  put,
  read,
  readyEvent,
  takenInBase,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";

const MINUTE_MS = 60_000;
type Resale = Omit<SetFolieEventResalePayload, "version">;
const AT_PAID_PRICE: Resale = {
  price: "paid",
  opens: "sold_out",
  closesMinutesBefore: 120,
  feeCents: 0,
};

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fe_rp"),
    ],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  image = await poster(ctx, 961);
  await linkAccount(ctx, arcs);
});

const admin = () => ctx.asSub("staff-e2e");

/** La boîte d'envoi, relayée jusqu'au calme. */
async function relayAll(): Promise<void> {
  const relay = ctx.app.get(OutboxRelay);
  for (let round = 0; round < 4; round += 1) {
    await relay.sweep();
    await ctx.drain();
  }
}

/** Une soirée ouverte à la revente. */
async function reselling(
  capacity: number,
  over: Partial<Resale> = {},
  policy: "refund" | "overbook" = "refund",
): Promise<ReadyEvent> {
  const event = await sellingEvent(ctx, arcs, image, { capacity, policy });
  const { version } = await read(ctx, event.id);
  await put(ctx, event.id, "resale", { version, ...AT_PAID_PRICE, ...over }).expect(204);
  return event;
}

interface Seller {
  readonly purchaseId: string;
  readonly token: string;
  readonly ticketId: string;
}

function list(seller: Seller, askedCents: number | null = null) {
  return ctx
    .http()
    .post(`${TICKETS}/${seller.ticketId}/resale`)
    .set("x-lfc-client-ip", nextIp())
    .set(ACCESS_HEADER, seller.token)
    .send({ askedCents });
}
function withdraw(seller: Seller) {
  return ctx
    .http()
    .delete(`${TICKETS}/${seller.ticketId}/resale`)
    .set("x-lfc-client-ip", nextIp())
    .set(ACCESS_HEADER, seller.token);
}

/** Un acheteur, son billet, mis en vente. */
async function selling(event: ReadyEvent, askedCents: number | null = null): Promise<Seller> {
  const buyer = await paying(ctx, event, 1);
  await settled(ctx, buyer);
  const { id } = await ctx.prisma.folieEventTicket.findFirstOrThrow({
    where: { purchaseId: buyer.purchaseId },
  });
  const { purchaseId } = buyer;
  const seller = { purchaseId, token: purchaseAccess(ctx, purchaseId), ticketId: id };
  await list(seller, askedCents).expect(204);
  return seller;
}

function holdResale(event: ReadyEvent, selection: Opened, count = 1) {
  return ctx
    .http()
    .post(`${SELECTIONS}/${selection.id}/resale-lines`)
    .set("x-lfc-client-ip", nextIp())
    .set(SECRET_HEADER, selection.secret)
    .send({ sessionId: event.sessionId, ticketTypeId: event.ticketTypeId, count });
}

async function payingResale(event: ReadyEvent, count = 1): Promise<Paying> {
  const selection = await opened(ctx, event);
  await holdResale(event, selection, count).expect(202);
  const started = jsonBody<{ purchaseId: string; collection: { token: string } }>(
    await pay(ctx, selection).expect(200),
  );
  const providerRef = started.collection.token.replace(/_secret$/u, "");
  return { ...selection, purchaseId: started.purchaseId, providerRef };
}

async function onSale(event: ReadyEvent) {
  const view = await ctx
    .http()
    .get(`${PUBLIC}/${event.slug}/availability`)
    .set("x-lfc-client-ip", nextIp())
    .expect(200);
  return jsonBody<FolieEventLiveSaleView>(view).resales;
}

const stockOf = (event: ReadyEvent) =>
  ctx.prisma.folieEventTicketTypeStock.findUniqueOrThrow({
    where: { ticketTypeId: event.ticketTypeId },
    select: { taken: true, sold: true, highWater: true },
  });
const purchaseState = async (id: string) =>
  (await ctx.prisma.folieEventPurchase.findUniqueOrThrow({ where: { id } })).state;
const ticketOf = (id: string) => ctx.prisma.folieEventTicket.findUniqueOrThrow({ where: { id } });
const listingOf = (seller: Seller) =>
  ctx.prisma.folieEventResaleListing.findFirstOrThrow({ where: { ticketId: seller.ticketId } });

async function decisionsOf(purchaseId: string) {
  const rows = await ctx.prisma.folieEventRefundDecision.findMany({
    where: { purchaseId },
    include: { lines: true, creditNote: true },
  });
  return rows.map(({ reason, scope, decidedBy, lines, paymentRequestIds, creditNote }) => ({
    reason,
    scope,
    decidedBy,
    amounts: lines.map(({ amountCents }) => amountCents),
    requests: paymentRequestIds.length,
    credited: creditNote !== null,
  }));
}

const refundOf = (amountCents: number) => ({
  reason: "resold",
  scope: "tickets",
  decidedBy: null,
  amounts: [amountCents],
  requests: 1,
  credited: true,
});

async function due(event: ReadyEvent): Promise<readonly FolieEventRefundDueView[]> {
  return jsonBody(await admin().get(`${EVENTS}/${event.id}/refunds-due`).expect(200));
}

/** Le remboursement du vendeur en panne, le temps d'un geste : le vrai geste refuse, rien d'autre ne change. */
async function whileRefundsFail(gesture: () => Promise<void>): Promise<void> {
  const refunds = ctx.app.get(PurchaseRefunds, { strict: false });
  const refundResale = refunds.refundResale.bind(refunds);
  refunds.refundResale = () => Promise.reject(new Error("prestataire en panne"));
  try {
    await gesture();
  } finally {
    refunds.refundResale = refundResale;
  }
}

describe("Folie Events — acheter un billet en revente", () => {
  it("complet : le billet se propose, s'achète, l'ancien n'entre plus, et le vendeur est remboursé une fois", async () => {
    const event = await reselling(1, { feeCents: 200 });
    expect(await onSale(event)).toEqual([]);
    const seller = await selling(event);
    await relayAll();
    const before = await stockOf(event);
    expect(await onSale(event)).toEqual([
      {
        sessionId: event.sessionId,
        ticketTypeId: event.ticketTypeId,
        count: 1,
        priceCents: PRICE_CENTS,
      },
    ]);

    const buyer = await payingResale(event);
    expect(await onSale(event)).toEqual([]);
    expect(await takenInBase(ctx, event.sessionId)).toBe(await owed(ctx, event.sessionId));
    expect((await ticketOf(seller.ticketId)).state).toBe("valid");

    await settled(ctx, buyer);
    await relayAll();

    expect(await ticketOf(seller.ticketId)).toMatchObject({
      state: "cancelled",
      cancellationReason: "resold",
    });
    expect(await stockOf(event)).toEqual(before);
    expect(await takenInBase(ctx, event.sessionId)).toBe(1);
    expect(await owed(ctx, event.sessionId)).toBe(1);
    expect(await decisionsOf(seller.purchaseId)).toEqual([refundOf(PRICE_CENTS - 200)]);
    expect(await purchaseState(seller.purchaseId)).toBe("paid");
    expect(await due(event)).toEqual([]);

    const mine = await myTickets(ctx, seller.token).expect(200);
    expect(jsonBody<FolieEventPublicTicketsView>(mine).tickets).toEqual([
      expect.objectContaining({
        state: "cancelled",
        qr: null,
        resale: { state: "sold", refundCents: PRICE_CENTS - 200 },
      }),
    ]);
    const bought = await ctx.prisma.folieEventTicket.findFirstOrThrow({
      where: { purchaseId: buyer.purchaseId },
    });
    expect(bought).toMatchObject({ state: "valid", printPriceCents: PRICE_CENTS });
    expect(mine.text).not.toContain(bought.code);

    await ctx.app
      .get(ResaleRefunds, { strict: false })
      .refund((await listingOf(seller)).id, clock.now());
    expect(await decisionsOf(seller.purchaseId)).toHaveLength(1);
    expect(
      await ctx.prisma.mailRequest.count({ where: { template: "folie-event.ticket-resold" } }),
    ).toBe(1);
  });

  it("tant qu'il nous reste des places, la revente attend, sauf si l'équipe l'ouvre toujours", async () => {
    const event = await reselling(5);
    await selling(event);
    expect(await onSale(event)).toEqual([]);
    const refused = await holdResale(event, await opened(ctx, event)).expect(409);
    expect(refused.body).toMatchObject({ code: "folie_event.resale.not_offered" });

    const { version } = await read(ctx, event.id);
    await put(ctx, event.id, "resale", { version, ...AT_PAID_PRICE, opens: "always" }).expect(204);
    expect(await onSale(event)).toHaveLength(1);
    await settled(ctx, await payingResale(event));
    expect(await takenInBase(ctx, event.sessionId)).toBe(1);
  });

  it("le premier mis en vente part le premier, chacun à son prix", async () => {
    const event = await reselling(2, { price: "seller" });
    const first = await selling(event, 1_200);
    clock.set(new Date(clock.now().getTime() + MINUTE_MS));
    const second = await selling(event, 1_000);
    expect(await onSale(event)).toEqual([expect.objectContaining({ count: 2, priceCents: 1_200 })]);
    await settled(ctx, await payingResale(event));
    await relayAll();
    expect(await decisionsOf(first.purchaseId)).toEqual([refundOf(1_200)]);
    expect((await ticketOf(second.ticketId)).state).toBe("valid");
  });

  it.each([
    ["monté : l'acheteur paie plus, le vendeur reçoit ce qu'il a payé", 3_500, PRICE_CENTS],
    ["baissé : le vendeur reçoit ce que paie l'acheteur", 500, 500],
  ])("au prix du moment, %s", async (_case, nowCents, dueCents) => {
    const event = await reselling(1, { price: "current" });
    const seller = await selling(event);
    const { version } = await read(ctx, event.id);
    await put(ctx, event.id, `ticket-types/${event.ticketTypeId}/price-steps`, {
      version,
      steps: [],
      manualPriceCents: nowCents,
    }).expect(204);
    const buyer = await payingResale(event);
    await settled(ctx, buyer);
    await relayAll();
    expect(
      await ctx.prisma.folieEventPurchase.findUniqueOrThrow({ where: { id: buyer.purchaseId } }),
    ).toMatchObject({ state: "paid", totalCents: nowCents });
    expect(await decisionsOf(seller.purchaseId)).toEqual([refundOf(dueCents)]);
  });

  it("neuf acheteurs au même instant pour trois billets : trois gardes, une par billet", async () => {
    const event = await reselling(3);
    for (let n = 0; n < 3; n += 1) {
      await selling(event);
    }
    const buyers: Opened[] = [];
    for (let n = 0; n < 9; n += 1) {
      buyers.push(await opened(ctx, event));
    }
    const statuses = await Promise.all(
      buyers.map(async (buyer) => (await holdResale(event, buyer)).status),
    );
    expect(new Set(statuses)).toEqual(new Set([202, 409]));
    const holds = await ctx.prisma.folieEventSeatHold.findMany({
      where: { resaleListingId: { not: null } },
    });
    expect(holds).toHaveLength(3);
    expect(new Set(holds.map(({ resaleListingId }) => resaleListingId)).size).toBe(3);
    expect(await takenInBase(ctx, event.sessionId)).toBe(await owed(ctx, event.sessionId));
  });
});

describe("Folie Events — pendant qu'un acheteur tient le billet", () => {
  it("ni le vendeur ni l'équipe ne le reprennent ; l'achat abandonné, il est rendu tel quel", async () => {
    const event = await reselling(1);
    const seller = await selling(event);
    await holdResale(event, await opened(ctx, event)).expect(202);
    for (const refused of [await withdraw(seller), await cancelTicket(ctx, seller.ticketId)]) {
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: "folie_event.resale.being_bought" });
    }
    clock.set(new Date(clock.now().getTime() + HOLD_MINUTES * MINUTE_MS));
    await sweep(ctx).expect(200);
    expect(await takenInBase(ctx, event.sessionId)).toBe(1);
    expect(await onSale(event)).toHaveLength(1);
    await withdraw(seller).expect(204);
    expect((await ticketOf(seller.ticketId)).state).toBe("valid");
  });

  it("une garde échue que rien n'a balayée laisse la place au suivant", async () => {
    const event = await reselling(1);
    await selling(event);
    await holdResale(event, await opened(ctx, event)).expect(202);
    clock.set(new Date(clock.now().getTime() + HOLD_MINUTES * MINUTE_MS));
    await holdResale(event, await opened(ctx, event)).expect(202);
    expect(await takenInBase(ctx, event.sessionId)).toBe(await owed(ctx, event.sessionId));
  });

  it("entré à la porte avant le paiement : la commande est à rembourser, et rien d'autre n'a bougé", async () => {
    const event = await reselling(1);
    const seller = await selling(event);
    const buyer = await payingResale(event);
    await enter(ctx, arcs, seller.ticketId, clock.now());
    await settled(ctx, buyer);
    expect(await purchaseState(buyer.purchaseId)).toBe("paid_unfulfilled");
    expect((await ticketOf(seller.ticketId)).state).toBe("used");
    expect(await takenInBase(ctx, event.sessionId)).toBe(1);
    expect(await decisionsOf(seller.purchaseId)).toEqual([]);
  });

  it("un paiement tardif ne reprend jamais une revente, même si la soirée dépasse la jauge", async () => {
    const event = await reselling(1, {}, "overbook");
    const seller = await selling(event);
    const buyer = await payingResale(event);
    pastPaying(clock);
    await sweep(ctx).expect(200);
    await settled(ctx, buyer);
    expect(await purchaseState(buyer.purchaseId)).toBe("paid_unfulfilled");
    expect((await ticketOf(seller.ticketId)).state).toBe("valid");
    expect((await listingOf(seller)).state).toBe("listed");
    expect(await takenInBase(ctx, event.sessionId)).toBe(1);
  });
});

describe("Folie Events — l'argent du vendeur", () => {
  it("deux ventes croisées encaissées au même instant : aucune ne bloque l'autre", async () => {
    const event = await reselling(2);
    const first = await selling(event);
    clock.set(new Date(clock.now().getTime() + MINUTE_MS));
    const second = await selling(event);
    const one = await payingResale(event);
    const two = await payingResale(event);
    await Promise.all([settled(ctx, one), settled(ctx, two)]);
    await relayAll();
    for (const seller of [first, second]) {
      expect(await decisionsOf(seller.purchaseId)).toEqual([refundOf(PRICE_CENTS)]);
    }
    expect(await takenInBase(ctx, event.sessionId)).toBe(2);
    expect(await owed(ctx, event.sessionId)).toBe(2);
  });

  it("en panne : le vendeur se voit dans « À rembourser », se relance, et n'est remboursé qu'une fois", async () => {
    const event = await reselling(1, { feeCents: 200 });
    const seller = await selling(event);
    const buyer = await payingResale(event);
    await whileRefundsFail(async () => {
      await settled(ctx, buyer);
      await relayAll();
    });
    expect((await ticketOf(seller.ticketId)).cancellationReason).toBe("resold");
    const { id } = await listingOf(seller);
    expect(await due(event)).toEqual([
      expect.objectContaining({
        purchaseId: seller.purchaseId,
        reason: "resold",
        dueCents: PRICE_CENTS - 200,
        resaleListingId: id,
      }),
    ]);
    // En base aussi : une revente ne rend que le montant figé à la vente.
    await expect(
      ctx.prisma.folieEventRefundDecision.create({
        data: {
          id: "rd_faux",
          purchaseId: seller.purchaseId,
          legalEntityId: arcs,
          eventId: event.id,
          reason: "resold",
          scope: "tickets",
          decidedAt: clock.now(),
          resaleListingId: id,
          lines: { create: { ticketId: seller.ticketId, amountCents: PRICE_CENTS } },
        },
      }),
    ).rejects.toThrow(/montant figé/u);
    const retry = () => admin().post(`/folie-event/admin/resales/${id}/refund`);
    await Promise.all([retry().expect(204), retry().expect(204)]);
    await retry().expect(204);
    clock.set(new Date(clock.now().getTime() + 60 * MINUTE_MS));
    await relayAll();
    expect(await decisionsOf(seller.purchaseId)).toEqual([refundOf(PRICE_CENTS - 200)]);
    expect(await due(event)).toEqual([]);
    await admin().post("/folie-event/admin/resales/inconnue/refund").expect(404);
  });

  it("la soirée annulée avant son remboursement : le vendeur reçoit ce que la revente lui doit, pas le prix entier", async () => {
    const event = await reselling(1, { price: "seller" });
    const seller = await selling(event, 1_000);
    const buyer = await payingResale(event);
    await whileRefundsFail(async () => {
      await settled(ctx, buyer);
      await relayAll();
    });
    const { version } = await read(ctx, event.id);
    await admin()
      .post(`${EVENTS}/${event.id}/paid-cancellation`)
      .send({ version, reason: "Tempête", purchases: 1, amountCents: 1_000 })
      .expect(204);
    clock.set(new Date(clock.now().getTime() + 60 * MINUTE_MS));
    await relayAll();
    expect(await decisionsOf(seller.purchaseId)).toEqual([refundOf(1_000)]);
  });
});

describe("Folie Events — les reventes vues par l'équipe", () => {
  it("la liste dit qui vend, qui a acheté et si le vendeur est remboursé ; le bilan compte une place", async () => {
    const event = await reselling(2, { price: "seller", feeCents: 100 });
    const seller = await selling(event, 1_200);
    clock.set(new Date(clock.now().getTime() + MINUTE_MS));
    const waiting = await selling(event, 1_000);
    const buyer = await payingResale(event);
    await settled(ctx, buyer);
    await relayAll();
    await holdResale(event, await opened(ctx, event)).expect(202);

    const resales = (query = "") => admin().get(`${EVENTS}/${event.id}/resales${query}`);
    const page = jsonBody<FolieEventResalesPageView>(await resales().expect(200));
    expect(page.total).toBe(2);
    expect(page.items).toEqual([
      expect.objectContaining({
        id: (await listingOf(waiting)).id,
        state: "listed",
        sale: null,
      }),
      expect.objectContaining({
        id: (await listingOf(seller)).id,
        state: "sold",
        askedCents: 1_200,
        heldUntil: null,
        sale: { buyerName: "Ana Lopez", soldCents: 1_200, dueCents: 1_100, refunded: true },
      }),
    ]);
    expect(page.items[0]?.heldUntil).toMatch(/T/u);
    const second = jsonBody<FolieEventResalesPageView>(
      await resales("?offset=1&limit=1").expect(200),
    );
    expect(second.items.map(({ state }) => state)).toEqual(["sold"]);

    const report = jsonBody<FolieEventReportView>(
      await admin().get(`${EVENTS}/${event.id}/report`).expect(200),
    );
    expect(report.tickets).toMatchObject({
      sold: { issued: 2, standing: 2, cancelled: 0, valueCents: PRICE_CENTS + 1_200 },
      resold: { count: 1, soldCents: 1_200, dueCents: 1_100 },
    });
    expect(report.revenue).toMatchObject({
      collectedCents: 2 * PRICE_CENTS + 1_200,
      refundDecidedCents: 1_100,
    });

    // La première page compte comme le bilan : la place du vendeur et celle de son acheteur
    // n'en font qu'une. L'instant présent est exclu.
    clock.set(new Date(clock.now().getTime() + 1_000));
    const { sales } = jsonBody<FolieEventDashboardView>(
      await admin().get(`${EVENT_ROOT}/dashboard`).expect(200),
    );
    expect(sales?.current).toMatchObject({
      tickets: { paid: 2, all: 2 },
      collectedCents: 2 * PRICE_CENTS + 1_200,
    });

    const guests = jsonBody<FolieEventGuestsPageView>(
      await admin().get(`${EVENTS}/${event.id}/guests`).expect(200),
    );
    expect(guests.items.find(({ id }) => id === seller.purchaseId)?.tickets).toEqual([
      expect.objectContaining({ state: "cancelled", resold: true, given: false }),
    ]);

    // La courbe compte comme le bilan : une revente ne prend pas de place de plus.
    const curve = jsonBody<FolieEventSalesCurveView>(
      await admin().get(`${EVENTS}/${event.id}/sales-curve`).expect(200),
    );
    const { day } = instantToLocal(clock.now());
    expect(curve.ticketTypes.map(({ days }) => days)).toEqual([[{ day, count: 2 }]]);

    const file = await admin().get(`${EVENTS}/${event.id}/guests/export`).expect(200);
    expect(file.headers["content-type"]).toContain("text/csv");
    expect(file.headers["content-disposition"]).toContain("inscrits-EV-");
    expect(file.text.trimEnd().split("\r\n")).toHaveLength(1 + 3);
    expect(file.text).toContain('"Revendu"');
  });

  it("hors du mur, ou sans le droit des inscrits : rien ne se lit", async () => {
    await hirePaul(ctx, [arcs]);
    const theirs = await readyEvent(ctx, isere, image);
    await ctx.asSub(PAUL_SUB).get(`${EVENTS}/${theirs.id}/resales`).expect(404);
    await ctx.asSub(MARIE_SUB).get(`${EVENTS}/${theirs.id}/resales`).expect(403);
    await admin().get(`${EVENTS}/inconnu/resales`).expect(404);
    await ctx.asSub(PAUL_SUB).get(`${EVENTS}/${theirs.id}/guests/export`).expect(404);
    await ctx.asSub(MARIE_SUB).get(`${EVENTS}/${theirs.id}/guests/export`).expect(403);
    await ctx.asSub(MARIE_SUB).get(`${EVENTS}/${theirs.id}/sales-curve`).expect(404);
    await ctx.asSub(PAUL_SUB).get(`${EVENTS}/${theirs.id}/sales-curve`).expect(403);
  });
});
