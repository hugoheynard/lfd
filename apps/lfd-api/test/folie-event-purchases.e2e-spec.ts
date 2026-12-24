/**
 * E2E de **la commande Folie Event** (`plan-e4.md`, lot E4.4, § 5.3 à § 5.5,
 * § 10 et § 13) : payer une sélection, encaisser par le vrai chemin du
 * webhook de `payment`, émettre les billets une fois, et le paiement tardif
 * sous ses deux politiques. Le prestataire est doublé (`card-payments.ts`).
 *
 * Seul le vrai Postgres prouve les verrous, l'unicité de la commande, les
 * compteurs `taken`/`sold`/`high_water` et l'égalité de la jauge.
 */
import {
  FOLIE_EVENT_SELECTION_HEADER,
  type FolieEventSelectionView,
} from "@lfd/folie-event-contracts";

import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardPaid, cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { eventScene, poster } from "./folie-event-scene.js";
import { takenInBase } from "./folie-event-seats-scene.js";
import {
  PRICE_CENTS,
  SECRET_HEADER,
  SELECTIONS,
  hold,
  linkAccount,
  opened,
  owed,
  pastPaying,
  pay,
  paying,
  provider,
  sellingEvent,
  settled,
  sweep,
  type Opened,
} from "./folie-event-purchases-scene.js";
import { nextIp } from "./folie-event-registration-scene.js";

// L'horloge de l'API, recalée sur maintenant avant chaque test : seules les échéances l'avancent.
const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fe"),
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
  image = await poster(ctx, 934);
  await linkAccount(ctx, arcs);
});

const admin = () => ctx.asSub("staff-e2e");

async function selectionInBase(selectionId: string) {
  const row = await ctx.prisma.folieEventSelection.findUniqueOrThrow({
    where: { id: selectionId },
    include: { holds: { orderBy: { id: "asc" } } },
  });
  return { state: row.state, holds: row.holds.map(({ state }) => state) };
}

async function ticketsOf(purchaseId: string) {
  return ctx.prisma.folieEventTicket.findMany({ where: { purchaseId }, orderBy: { id: "asc" } });
}

/** Ce que l'écran de l'acheteur relit de sa sélection. */
async function readBack(buyer: Opened): Promise<FolieEventSelectionView> {
  const response = await ctx
    .http()
    .get(`${SELECTIONS}/${buyer.id}`)
    .set("x-lfc-client-ip", nextIp())
    .set(FOLIE_EVENT_SELECTION_HEADER, buyer.secret)
    .expect(200);
  return jsonBody<FolieEventSelectionView>(response);
}

describe("Folie Events — payer une sélection", () => {
  it("la dernière place : une seule sélection la garde, et son paiement émet un billet payé", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 1 });
    const [a, b] = await Promise.all([opened(ctx, event), opened(ctx, event)]);
    if (a === undefined || b === undefined) throw new RangeError("deux sélections attendues");
    const statuses = (await Promise.all([hold(ctx, event, a, 1), hold(ctx, event, b, 1)])).map(
      ({ status }) => status,
    );
    expect([...statuses].sort()).toEqual([202, 409]);
    const winner = statuses[0] === 202 ? a : b;

    const started = jsonBody<{ purchaseId: string; amountCents: number }>(
      await pay(ctx, winner).expect(200),
    );
    expect(started.amountCents).toBe(PRICE_CENTS);
    const key = await ctx
      .http()
      .get(`/folie-event/public/purchases/${started.purchaseId}/card-key`)
      .set(SECRET_HEADER, winner.secret)
      .expect(200);
    expect(jsonBody<{ publishableKey: string }>(key).publishableKey).toBe("pk_e2e");
    await ctx
      .http()
      .get(`/folie-event/public/purchases/${started.purchaseId}/card-key`)
      .expect(404);

    const purchase = await ctx.prisma.folieEventPurchase.findUniqueOrThrow({
      where: { id: started.purchaseId },
    });
    await cardPaid(ctx, provider(ctx).issued.at(-1) ?? "");

    const tickets = await ticketsOf(purchase.id);
    expect(tickets).toHaveLength(1);
    expect(tickets[0]).toMatchObject({ printMention: "paid", printPriceCents: PRICE_CENTS });
    expect(tickets[0]?.printVatRatePercent?.toNumber()).toBe(5.5);
    expect(await takenInBase(ctx, event.sessionId)).toBe(1);
    expect(await owed(ctx, event.sessionId)).toBe(1);
  });

  it("rejoué, « payer » rend la même intention ; le webhook rejoué n'émet qu'un jeu de billets", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paying(ctx, event, 2);
    const again = jsonBody<{ purchaseId: string }>(await pay(ctx, buyer).expect(200));
    expect(again.purchaseId).toBe(buyer.purchaseId);
    expect(provider(ctx).issued.filter((ref) => ref === buyer.providerRef)).toHaveLength(1);

    await settled(ctx, buyer);
    await settled(ctx, buyer);

    expect(await ticketsOf(buyer.purchaseId)).toHaveLength(2);
    await pay(ctx, buyer).expect(409);
    expect(await owed(ctx, event.sessionId)).toBe(await takenInBase(ctx, event.sessionId));
  });

  it("deux paiements au seuil d'une marche : le rang compte les deux, la garde suivante voit le prix haut", async () => {
    const event = await sellingEvent(ctx, arcs, image, {
      capacity: 10,
      step: { fromRank: 3, priceCents: 2000 },
    });
    const first = await paying(ctx, event, 1);
    const second = await paying(ctx, event, 1);
    await Promise.all([settled(ctx, first), settled(ctx, second)]);

    const stock = await ctx.prisma.folieEventTicketTypeStock.findUniqueOrThrow({
      where: { ticketTypeId: event.ticketTypeId },
    });
    expect({ sold: stock.sold, highWater: stock.highWater }).toEqual({ sold: 2, highWater: 2 });
    const third = await opened(ctx, event);
    await hold(ctx, event, third, 1).expect(202);
    const view = jsonBody<{ lines: { unitPriceCents: number }[] }>(
      await ctx
        .http()
        .get(`/folie-event/public/selections/${third.id}`)
        .set(SECRET_HEADER, third.secret)
        .expect(200),
    );
    expect(view.lines.map(({ unitPriceCents }) => unitPriceCents)).toEqual([2000]);
    const prices = [
      ...(await ticketsOf(first.purchaseId)),
      ...(await ticketsOf(second.purchaseId)),
    ];
    expect(prices.map(({ printPriceCents }) => printPriceCents)).toEqual([
      PRICE_CENTS,
      PRICE_CENTS,
    ]);
  });

  it("prepare refusé : la sélection rouvre, ses gardes repassent held, et le paiement suivant aboutit", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const selection = await opened(ctx, event);
    await hold(ctx, event, selection, 1).expect(202);
    provider(ctx).intentUnavailable = true;
    await pay(ctx, selection).expect(500);
    provider(ctx).intentUnavailable = false;

    expect(await selectionInBase(selection.id)).toEqual({ state: "open", holds: ["held"] });
    const purchase = await ctx.prisma.folieEventPurchase.findFirstOrThrow({
      where: { selectionId: selection.id },
    });
    expect(purchase).toMatchObject({ state: "open", cardPaymentId: null });

    await hold(ctx, event, selection, 1).expect(202);
    const { amountCents } = jsonBody<{ amountCents: number }>(
      await pay(ctx, selection).expect(200),
    );
    expect(amountCents).toBe(2 * PRICE_CENTS);
    expect(await selectionInBase(selection.id)).toEqual({
      state: "paying",
      holds: ["paying", "paying"],
    });
  });
});

describe("Folie Events — le paiement échu, puis tardif", () => {
  it("un paiement encaissé pendant l'annulation de son intention : aucune place rendue, des billets", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 4 });
    const buyer = await paying(ctx, event, 2);
    pastPaying(clock);
    provider(ctx).cancellation = { kind: "already_paid" };
    provider(ctx).states.set(buyer.providerRef, "succeeded");

    expect(jsonBody<object>(await sweep(ctx).expect(200))).toEqual({
      expired: 0,
      abandoned: 0,
      settled: 1,
    });
    expect(await ticketsOf(buyer.purchaseId)).toHaveLength(2);
    expect(await takenInBase(ctx, event.sessionId)).toBe(2);
    await settled(ctx, buyer);
    expect(await ticketsOf(buyer.purchaseId)).toHaveLength(2);
    expect(await owed(ctx, event.sessionId)).toBe(2);
    provider(ctx).cancellation = { kind: "cancelled" };
  });

  it("échu puis payé avec une place libre : les places sont reprises, aux prix figés", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 4 });
    const buyer = await paying(ctx, event, 2);
    pastPaying(clock);
    expect(jsonBody<object>(await sweep(ctx).expect(200))).toMatchObject({ abandoned: 1 });
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);

    await settled(ctx, buyer);

    expect(await ticketsOf(buyer.purchaseId)).toHaveLength(2);
    expect(await takenInBase(ctx, event.sessionId)).toBe(2);
    expect(await owed(ctx, event.sessionId)).toBe(2);
  });

  it("échu puis payé sans place, sous « rembourser » : à rembourser, puis remboursé à la main", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 2 });
    const late = await paying(ctx, event, 2);
    pastPaying(clock);
    await sweep(ctx).expect(200);
    const onTime = await paying(ctx, event, 2);
    await settled(ctx, onTime);

    await settled(ctx, late);

    expect(await ticketsOf(late.purchaseId)).toHaveLength(0);
    const row = await ctx.prisma.folieEventPurchase.findUniqueOrThrow({
      where: { id: late.purchaseId },
    });
    expect(row.state).toBe("paid_unfulfilled");
    // Échue mais débitée : l'écran ne doit pas proposer de recommencer.
    expect(await readBack(late)).toMatchObject({ state: "expired", payment: "without_tickets" });
    expect(await owed(ctx, event.sessionId)).toBe(await takenInBase(ctx, event.sessionId));
    const due = jsonBody<{ purchaseId: string; reason: string }[]>(
      await admin().get(`/folie-event/admin/events/${event.id}/refunds-due`).expect(200),
    );
    expect(due).toEqual([
      expect.objectContaining({ purchaseId: late.purchaseId, reason: "unfulfilled" }),
    ]);

    await admin()
      .post(`/folie-event/admin/purchases/${late.purchaseId}/refunded-by-hand`)
      .expect(204);
    await admin()
      .post(`/folie-event/admin/purchases/${onTime.purchaseId}/refunded-by-hand`)
      .expect(409);
    expect(
      jsonBody<unknown[]>(
        await admin().get(`/folie-event/admin/events/${event.id}/refunds-due`).expect(200),
      ),
    ).toEqual([]);
    expect(
      await ctx.prisma.activityEvent.count({
        where: { type: { startsWith: "folie_event_purchase." } },
      }),
    ).toBe(2);
  });

  it("échu puis payé sans place, sous « dépasser la jauge » : la jauge est dépassée, la prise suivante refusée", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 2, policy: "overbook" });
    const late = await paying(ctx, event, 2);
    pastPaying(clock);
    await sweep(ctx).expect(200);
    const onTime = await paying(ctx, event, 2);
    await settled(ctx, onTime);

    await settled(ctx, late);

    expect(await ticketsOf(late.purchaseId)).toHaveLength(2);
    expect(await readBack(late)).toMatchObject({ state: "expired", payment: "paid" });
    expect(await takenInBase(ctx, event.sessionId)).toBe(4);
    expect(await owed(ctx, event.sessionId)).toBe(4);
    const row = await ctx.prisma.folieEventPurchase.findUniqueOrThrow({
      where: { id: late.purchaseId },
    });
    expect(row).toMatchObject({ state: "paid", overbooked: true });
    const next = await opened(ctx, event);
    await hold(ctx, event, next, 1).expect(409);
  });

  it("un billet payé annulé par l'équipe rend sa place, sort du rang et met sa commande « à rembourser »", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 4 });
    const buyer = await paying(ctx, event, 1);
    await settled(ctx, buyer);
    const [ticket] = await ticketsOf(buyer.purchaseId);

    await admin()
      .post(`/folie-event/admin/tickets/${ticket?.id ?? ""}/cancel`)
      .send({ reason: "Remboursé à la demande" })
      .expect(204);

    const stock = await ctx.prisma.folieEventTicketTypeStock.findUniqueOrThrow({
      where: { ticketTypeId: event.ticketTypeId },
    });
    expect({ taken: stock.taken, sold: stock.sold, highWater: stock.highWater }).toEqual({
      taken: 0,
      sold: 0,
      highWater: 1,
    });
    const due = jsonBody<{ reason: string; cancelledTickets: number }[]>(
      await admin().get(`/folie-event/admin/events/${event.id}/refunds-due`).expect(200),
    );
    expect(due).toEqual([
      expect.objectContaining({ reason: "tickets_cancelled", cancelledTickets: 1 }),
    ]);
  });

  /** Régression : un billet annulé suffisait à dire la commande remboursée, et l'argent des autres s'oubliait. */
  it("une commande qui garde un billet valide ne se dit pas remboursée à la main", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 4 });
    const buyer = await paying(ctx, event, 2);
    await settled(ctx, buyer);
    const cancel = (id: string) =>
      admin()
        .post(`/folie-event/admin/tickets/${id}/cancel`)
        .send({ reason: "Remboursé à la demande" })
        .expect(204);
    const byHand = () =>
      admin().post(`/folie-event/admin/purchases/${buyer.purchaseId}/refunded-by-hand`);
    const [first, second] = await ticketsOf(buyer.purchaseId);

    await cancel(first?.id ?? "");
    const refused = await byHand().expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toContain("1 billet(s) valable(s)");

    await cancel(second?.id ?? "");
    await byHand().expect(204);
  });
});
