/**
 * **Folie Event — la première page** (`tableau-de-bord.md`), sur le vrai Postgres : la
 * semaine et son remplissage, les ventes face à la semaine d'avant, le total égal à celui
 * du bilan, et le mur entre deux sociétés.
 */
import type {
  FolieEventCompanyTotalView,
  FolieEventDashboardView,
} from "@lfd/backoffice-contracts";
import { addDays } from "@lfd/contracts";

import type { FolieEventReportView } from "../src/folie-event/ticketing/report/application/event-report.views.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { offerBody, offered, recipient } from "./folie-event-guests-scene.js";
import {
  PRICE_CENTS,
  linkAccount,
  paying,
  sellingEvent,
  settled,
} from "./folie-event-purchases-scene.js";
import { EVENT_ROOT, MARIE_SUB, eventScene, poster } from "./folie-event-scene.js";
import { EVENTS, PARTY_DAY, READY, move, put, readyEvent } from "./folie-event-seats-scene.js";
import { hireLise, LISE } from "./seating-scene.js";

const DASHBOARD = `${EVENT_ROOT}/dashboard`;
const WEEK_MS = 7 * 24 * 3_600_000;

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
      cardProvidersOverride("pi_fe_db"),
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
  image = await poster(ctx, 943);
  await linkAccount(ctx, arcs);
});

const STAFF = "staff-e2e";

async function weekOf(day?: string, sub = STAFF): Promise<FolieEventDashboardView> {
  const query = day === undefined ? {} : { day };
  return jsonBody<FolieEventDashboardView>(
    await ctx.asSub(sub).get(DASHBOARD).query(query).expect(200),
  );
}

async function totalsOf(sub = STAFF): Promise<readonly FolieEventCompanyTotalView[]> {
  return jsonBody<FolieEventCompanyTotalView[]>(
    await ctx.asSub(sub).get(`${DASHBOARD}/totals`).expect(200),
  );
}

describe("Folie Event — la première page", () => {
  it("la semaine d'une soirée la montre avec son affiche et ses places ; un brouillon ne compte pas", async () => {
    const event = await readyEvent(ctx, arcs, image);
    await move(ctx, event.id, "publish", READY).expect(204);
    await offered(ctx, event.id, offerBody(event, [recipient("ada@example.test", { count: 2 })]));
    const draft = await readyEvent(ctx, arcs, image);

    const week = await weekOf(PARTY_DAY);
    expect(week.sessions).toHaveLength(2);
    const shown = week.sessions.find(({ eventId }) => eventId === event.id);
    expect(shown).toMatchObject({
      day: PARTY_DAY,
      posterUrl: image,
      status: "published",
      taken: 2,
    });
    expect(week.sessions.find(({ eventId }) => eventId === draft.id)?.status).toBe("draft");
    expect(week.filling).toEqual({ taken: 2, capacity: shown?.capacity });
    expect((await weekOf(addDays(PARTY_DAY, 7))).sessions).toEqual([]);
    await ctx.asSub(STAFF).get(DASHBOARD).query({ day: "2027-02-30" }).expect(400);
  });

  it("un événement mis en avant le dit sur sa semaine, journalisé une fois, et seulement dans ses sociétés", async () => {
    const event = await readyEvent(ctx, arcs, image);
    const body = { version: READY, featured: true };
    await put(ctx, event.id, "featured", body).expect(204);
    await put(ctx, event.id, "featured", body).expect(204);
    expect((await weekOf(PARTY_DAY)).sessions.map(({ featured }) => featured)).toEqual([true]);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_event_event.featured_changed" },
    });
    expect(facts.map(({ payload }) => payload)).toEqual([
      expect.objectContaining({ featured: true }),
    ]);
    await put(ctx, event.id, "featured", { version: READY, featured: false }).expect(409);
    // Marie ne gère que les Arcs.
    const foreign = await readyEvent(ctx, isere, image);
    await ctx.asSub(MARIE_SUB).put(`${EVENTS}/${foreign.id}/featured`).send(body).expect(404);
  });

  it("les ventes se comptent quand elles sont faites, face à la semaine d'avant", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 20 });
    await offered(ctx, event.id, offerBody(event, [recipient("ada@example.test")]));
    await settled(ctx, await paying(ctx, event, 2));

    // L'instant présent est exclu : une vente se compte dès la suivante.
    clock.set(new Date(clock.now().getTime() + 1_000));
    const { sales } = await weekOf();
    expect(sales).toMatchObject({
      current: {
        tickets: { paid: 2, offered: 1, free: 0, all: 3 },
        collectedCents: 2 * PRICE_CENTS,
      },
      previous: { tickets: { all: 0 }, collectedCents: 0 },
      sameHour: true,
    });

    // La semaine d'après, à la même heure : elles sont dans la semaine d'avant.
    clock.set(new Date(Date.now() + WEEK_MS + 60_000));
    const later = await weekOf();
    expect(later.sales?.previous).toEqual(sales?.current);
    expect(later.sales?.current.tickets.all).toBe(0);
  });

  it("le total est celui du bilan ; une autre société et un autre droit n'en voient rien", async () => {
    await linkAccount(ctx, isere);
    const event = await sellingEvent(ctx, isere, image, { capacity: 20 });
    await settled(ctx, await paying(ctx, event, 2));
    clock.set(new Date(clock.now().getTime() + 1_000));
    const report = jsonBody<FolieEventReportView>(
      await ctx.asSub(STAFF).get(`${EVENTS}/${event.id}/report`).expect(200),
    );
    const { collectedCents, refundedCents, toRefundCents, netCents, paidPurchases } =
      report.revenue;
    expect(collectedCents).toBe(2 * PRICE_CENTS);
    const money = { collectedCents, refundedCents, toRefundCents, netCents, paidPurchases };
    expect(await totalsOf()).toEqual([expect.objectContaining({ legalEntityId: isere, ...money })]);

    // Marie ne gère que les Arcs.
    expect(await totalsOf(MARIE_SUB)).toEqual([]);
    expect((await weekOf(PARTY_DAY, MARIE_SUB)).sessions).toEqual([]);
    expect((await weekOf(undefined, MARIE_SUB)).sales?.current).toEqual({
      tickets: { paid: 0, offered: 0, free: 0, all: 0 },
      collectedCents: 0,
    });
    // Lise gère l'Isère, mais n'a que le droit du plan de table.
    await hireLise(ctx, [isere]);
    await ctx.asSub(LISE).get(DASHBOARD).expect(403);
    await ctx.asSub(LISE).get(`${DASHBOARD}/totals`).expect(403);
  });
});
