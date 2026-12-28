/**
 * **Folie Event — le bilan d'un événement** (`plan-e5.md`, § 6.5, lot E5.4),
 * sur le vrai Postgres : vendus, offerts, gratuits, réémis, présents, et la
 * recette par taux ; un billet reporté compte une fois, par sa vente ; « à
 * rendre » se lit sur ce que `payment` a rendu, pas sur l'état du billet.
 */
import type { FolieEventSalesCurveView } from "@lfd/backoffice-contracts";
import { addDays } from "@lfd/contracts";

import type { FolieEventDoorOpenedView } from "../src/folie-event/ticketing/door/application/door-access.views.js";
import { TicketSigner } from "../src/folie-event/ticketing/keys/domain/ticket-signer.js";
import type { FolieEventReportView } from "../src/folie-event/ticketing/report/application/event-report.views.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride, recordCardEvent } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { offerBody, offered, recipient } from "./folie-event-guests-scene.js";
import {
  PRICE_CENTS,
  linkAccount,
  paying,
  sellingEvent,
  settled,
  type Paying,
} from "./folie-event-purchases-scene.js";
import { body, nextIp, register, ticketIdsOf } from "./folie-event-registration-scene.js";
import { EVENT_ROOT, MARIE_SUB, eventScene, poster } from "./folie-event-scene.js";
import {
  EVENTS,
  PARTY_DAY,
  READY,
  move,
  read,
  readyEvent,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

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
      cardProvidersOverride("pi_fe_bl"),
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
  image = await poster(ctx, 942);
  await linkAccount(ctx, arcs);
});

const admin = () => ctx.asSub("staff-e2e");

async function reportOf(eventId: string): Promise<FolieEventReportView> {
  return jsonBody<FolieEventReportView>(
    await admin().get(`${EVENTS}/${eventId}/report`).expect(200),
  );
}

async function purchasedTicketIds(buyer: Paying): Promise<readonly string[]> {
  const rows = await ctx.prisma.folieEventTicket.findMany({
    where: { purchaseId: buyer.purchaseId },
    orderBy: { id: "asc" },
  });
  return rows.map(({ id }) => id);
}

/** Un remboursement constaté par `payment` chez le prestataire. */
function refundedAtProvider(buyer: Paying, amountCents: number) {
  return recordCardEvent(ctx, (eventId) => ({
    kind: "refund",
    eventId,
    eventType: "refund.updated",
    providerRef: buyer.providerRef,
    refundId: "re_fe_bl_1",
    amountCents,
    currency: "eur",
    status: "succeeded",
    createdAt: new Date(daysAgo(0)),
  }));
}

async function reschedule(event: ReadyEvent): Promise<void> {
  await move(ctx, event.id, "pause", (await read(ctx, event.id)).version).expect(204);
  const view = await read(ctx, event.id);
  await admin()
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
}

const DOOR = "/folie-event/door";

/** Une porte ouverte à la séance, et ces passages envoyés. */
async function passed(sessionId: string, ticketId: string): Promise<void> {
  const issued = jsonBody<{ openingCode: string }>(
    await admin()
      .post(`${EVENT_ROOT}/sessions/${sessionId}/door-accesses`)
      .set(INTENT_KEY, freshIntent())
      .send({ label: "Porte A" })
      .expect(201),
  );
  const opened = await ctx
    .http()
    .post(`${DOOR}/open`)
    .set("x-lfc-client-ip", nextIp())
    .send({ code: issued.openingCode })
    .expect(200);
  const at = clock.now().toISOString();
  const qr = ctx.app.get(TicketSigner, { strict: false }).sign(ticketId);
  await ctx
    .http()
    .post(`${DOOR}/passages`)
    .set("x-lfc-client-ip", nextIp())
    .set("x-folie-event-door-token", jsonBody<FolieEventDoorOpenedView>(opened).token)
    .send({
      since: "0",
      passages: [
        { clientId: "p-1", deviceAt: at, kind: "ticket_entry", qr },
        { clientId: "w-1", deviceAt: at, kind: "walk_in" },
      ],
    })
    .expect(200);
}

describe("Folie Events — le bilan d'un événement", () => {
  it("vendus, offerts et rendus ; la recette par taux ; « à rendre » tant que payment n'a pas rendu", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const first = await paying(ctx, event, 2);
    await settled(ctx, first);
    const second = await paying(ctx, event, 1);
    await settled(ctx, second);
    await offered(ctx, event.id, offerBody(event, [recipient("lea@example.fr")]));
    const [refundedTicket] = await purchasedTicketIds(first);
    await admin()
      .post(`/folie-event/admin/purchases/${first.purchaseId}/refunds`)
      .set(INTENT_KEY, freshIntent())
      .send({ ticketIds: [refundedTicket] })
      .expect(204);

    const decided = await reportOf(event.id);

    expect(decided.tickets).toEqual({
      sold: { issued: 3, standing: 2, used: 0, cancelled: 1, valueCents: 2 * PRICE_CENTS },
      offered: { issued: 1, standing: 1, used: 0, cancelled: 0, valueCents: PRICE_CENTS },
      free: { issued: 0, standing: 0, used: 0, cancelled: 0, valueCents: 0 },
      reissued: 0,
      refunded: 1,
      resold: { count: 0, soldCents: 0, dueCents: 0 },
    });
    expect(decided.revenue.byRate).toEqual([
      {
        vatRatePercent: 5.5,
        collectedCents: 3 * PRICE_CENTS,
        refundDecidedCents: PRICE_CENTS,
        netCents: 2 * PRICE_CENTS,
      },
    ]);
    expect(decided.revenue).toMatchObject({
      paidPurchases: 2,
      collectedCents: 3 * PRICE_CENTS,
      unticketedCents: 0,
      refundDecidedCents: PRICE_CENTS,
      refundedCents: 0,
      toRefundCents: PRICE_CENTS,
      netCents: 3 * PRICE_CENTS,
    });
    // La courbe : les trois places vendues, sans l'offerte ni l'annulation retirée.
    const { ticketTypes } = jsonBody<FolieEventSalesCurveView>(
      await admin().get(`${EVENTS}/${event.id}/sales-curve`).expect(200),
    );
    expect(ticketTypes.flatMap(({ days }) => days).map(({ count }) => count)).toEqual([3]);

    await refundedAtProvider(first, PRICE_CENTS);

    expect((await reportOf(event.id)).revenue).toMatchObject({
      refundedCents: PRICE_CENTS,
      toRefundCents: 0,
      netCents: 2 * PRICE_CENTS,
    });
  });

  it("un report ne vend rien : chaque billet compte une fois, par sa vente, et son réémis à part", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    await offered(ctx, event.id, offerBody(event, [recipient("lea@example.fr")]));
    const buyer = await paying(ctx, event, 2);
    await settled(ctx, buyer);

    await reschedule(event);

    const report = await reportOf(event.id);
    expect(report.tickets).toMatchObject({
      sold: { issued: 2, standing: 2, cancelled: 0, valueCents: 2 * PRICE_CENTS },
      offered: { issued: 1, standing: 1, cancelled: 0, valueCents: PRICE_CENTS },
      reissued: 3,
    });
    expect(report.revenue.byRate).toEqual([
      {
        vatRatePercent: 5.5,
        collectedCents: 2 * PRICE_CENTS,
        refundDecidedCents: 0,
        netCents: 2 * PRICE_CENTS,
      },
    ]);
  });

  it("une inscription gratuite compte à part, sans valeur ni recette ; la porte compte les présents", async () => {
    const event = await readyEvent(ctx, arcs, image);
    await move(ctx, event.id, "publish", READY).expect(204);
    const sent = body(event);
    await register(ctx, event.slug, sent).expect(202);
    const [ticketId = ""] = await ticketIdsOf(ctx, sent.requestId);

    await passed(event.sessionId, ticketId);

    const report = await reportOf(event.id);
    expect(report.tickets.free).toEqual({
      issued: 1,
      standing: 1,
      used: 1,
      cancelled: 0,
      valueCents: 0,
    });
    expect(report.revenue).toMatchObject({ byRate: [], paidPurchases: 0, collectedCents: 0 });
    expect(report.presence).toEqual({ ticketEntries: 1, walkIns: 1, exits: 0, attended: 2 });
  });

  it("un événement inconnu, ou d'une société que la personne ne gère pas : 404", async () => {
    const theirs = await readyEvent(ctx, isere, image);

    await admin().get(`${EVENTS}/inconnu/report`).expect(404);
    await ctx.asSub(MARIE_SUB).get(`${EVENTS}/${theirs.id}/report`).expect(404);
    await ctx
      .asSub(MARIE_SUB)
      .get(`${EVENTS}/${(await readyEvent(ctx, arcs, image)).id}/report`)
      .expect(200);
  });
});
