/**
 * **Folie Event — où se tient un événement** (`plan-des-salles.md`, S0), sur le vrai
 * Postgres : la jauge du lieu et celle de l'événement, deux soirées au même endroit, une
 * date qui suit son événement récurrent, et le mur entre deux sociétés.
 */
import type {
  FolieEventDashboardView,
  FolieEventRecurringCalendarView,
  FolieEventSpaceChoiceView,
  FolieEventVenueView,
} from "@lfd/backoffice-contracts";
import type request from "supertest";

import { weekdayOf } from "../src/folie-event/programme/recurring/domain/services/recurring-calendar.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { EVENT_ROOT, MARIE_SUB, eventScene, poster } from "./folie-event-scene.js";
import { offerBody, offered, recipient } from "./folie-event-guests-scene.js";
import {
  EVENTS,
  move,
  PARTY_DAY,
  put,
  read,
  READY,
  readyEvent,
} from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { ADMIN, ROOMS, venueOf } from "./seating-scene.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const RECURRING = `${EVENT_ROOT}/recurring-events`;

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
  image = await poster(ctx, 944);
});

async function space(venueId: string, name: string, maxAttendance: number | null) {
  const response = await ctx
    .asSub(ADMIN)
    .post(ROOMS)
    .set(INTENT_KEY, freshIntent())
    .send({
      place: { type: "folie_event_venue", id: venueId },
      name,
      maxAttendance,
      doors: [],
      partitions: [],
      blocks: [],
      widthCm: 1_000,
      lengthCm: 1_000,
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}
async function venueView(id: string): Promise<FolieEventVenueView> {
  return jsonBody(await ctx.asSub(ADMIN).get(`${EVENT_ROOT}/venues/${id}`).expect(200));
}
async function spacesOf(holder: string): Promise<FolieEventSpaceChoiceView> {
  return jsonBody(await ctx.asSub(ADMIN).get(`${holder}/spaces`).expect(200));
}
const choose = (
  holder: string,
  version: number,
  spaceIds: readonly string[] | null,
): request.Test => ctx.asSub(ADMIN).put(`${holder}/spaces`).send({ spaceIds, version });
async function fitOf(eventId: string): Promise<string | undefined> {
  const week = jsonBody<FolieEventDashboardView>(
    await ctx.asSub(ADMIN).get(`${EVENT_ROOT}/dashboard`).query({ day: PARTY_DAY }).expect(200),
  );
  return week.sessions.find((session) => session.eventId === eventId)?.spaceFit;
}
/** Le balayage horaire ; rend les séances à signaler. */
async function sweep(): Promise<number> {
  const response = await ctx
    .http()
    .post(`${EVENT_ROOT}/reminders/sweep`)
    .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
    .expect(200);
  return jsonBody<{ spaceAlerts: number }>(response).spaceAlerts;
}
const chosen = ({ spaces }: FolieEventSpaceChoiceView) =>
  spaces.filter((one) => one.chosen).map(({ name }) => name);

describe("Folie Event — où se tient un événement", () => {
  it("un lieu reçoit la somme des jauges de ses espaces, dès que toutes sont dites", async () => {
    const venueId = await venueOf(ctx, await readyEvent(ctx, arcs, image));
    const { enteredMaxAttendance } = await venueView(venueId);
    await space(venueId, "Folie Ground", 120);
    expect(await venueView(venueId)).toMatchObject({ maxAttendance: 120, spaceCount: 1 });
    await space(venueId, "La Fruitière", null);
    expect(await venueView(venueId)).toMatchObject({
      maxAttendance: enteredMaxAttendance,
      spaceCount: 2,
      spacesWithoutLimit: 1,
    });
  });

  it("la jauge d'un événement est celle de ses espaces : 50 places dans 40, c'est signalé", async () => {
    const event = await readyEvent(ctx, arcs, image);
    const holder = `${EVENTS}/${event.id}`;
    const venueId = await venueOf(ctx, event);
    const small = await space(venueId, "L'Atelier", 40);
    const large = await space(venueId, "Folie Ground", 120);
    expect((await read(ctx, event.id)).sessions[0]?.exceedsVenue).toBe(false);
    expect((await spacesOf(holder)).attendance).toEqual({ max: 160, fromSpaces: false });

    await choose(holder, 0, [small]).expect(204);
    expect(await spacesOf(holder)).toMatchObject({
      version: 1,
      attendance: { max: 40, fromSpaces: true },
    });
    expect((await read(ctx, event.id)).sessions[0]?.exceedsVenue).toBe(true);

    await choose(holder, 0, [large]).expect(409);
    await choose(holder, 1, [small, large]).expect(204);
    expect((await read(ctx, event.id)).sessions[0]?.exceedsVenue).toBe(false);
  });

  it("deux soirées au même endroit à la même heure se signalent, sans se refuser", async () => {
    const first = await readyEvent(ctx, arcs, image, { title: "Fondance" });
    const second = await readyEvent(ctx, arcs, image, { title: "DJ guest" });
    const venueId = await venueOf(ctx, first);
    const held = await read(ctx, second.id);
    await put(ctx, second.id, "details", {
      version: held.version,
      title: held.title,
      text: held.text,
      slug: held.slug,
      opensAt: held.opensAt,
      posterUrl: held.posterUrl,
      themeId: null,
      venueId,
    }).expect(204);
    const ground = await space(venueId, "Folie Ground", 120);
    const workshop = await space(venueId, "L'Atelier", 40);
    await choose(`${EVENTS}/${first.id}`, 0, [ground]).expect(204);
    await choose(`${EVENTS}/${second.id}`, 0, [workshop]).expect(204);
    expect((await spacesOf(`${EVENTS}/${first.id}`)).clashes).toEqual([]);

    await choose(`${EVENTS}/${second.id}`, 1, [workshop, ground]).expect(204);
    expect((await spacesOf(`${EVENTS}/${first.id}`)).clashes).toMatchObject([
      { eventId: second.id, title: "DJ guest", spaces: ["Folie Ground"] },
    ]);
    const week = jsonBody<FolieEventDashboardView>(
      await ctx.asSub(ADMIN).get(`${EVENT_ROOT}/dashboard`).query({ day: PARTY_DAY }).expect(200),
    );
    expect(week.sessions.map(({ clashes }) => clashes)).toEqual([true, true]);
    expect(week.sessions.find(({ eventId }) => eventId === first.id)?.spaces).toEqual([
      "Folie Ground",
    ]);
  });

  it("on vend avant d'attribuer ; les ventes dépassent la salle, l'équipe est prévenue une fois", async () => {
    const event = await readyEvent(ctx, arcs, image);
    const holder = `${EVENTS}/${event.id}`;
    const venueId = await venueOf(ctx, event);
    const small = await space(venueId, "La Petite Cuisine", 2);
    const large = await space(venueId, "La Fruitière", 3);
    await move(ctx, event.id, "publish", READY).expect(204);
    await offered(ctx, event.id, offerBody(event, [recipient("ada@example.test", { count: 2 })]));
    expect(await spacesOf(holder)).toMatchObject({ sold: 2, spaces: [{ busy: false }, {}] });
    expect(await fitOf(event.id)).toBe("unassigned");

    await choose(holder, 0, [small]).expect(204);
    expect(await fitOf(event.id)).toBe("fits");
    expect(await sweep()).toBe(0);
    await offered(ctx, event.id, offerBody(event, [recipient("bob@example.test")]));
    expect(await fitOf(event.id)).toBe("short");
    expect([await sweep(), await sweep()]).toEqual([1, 1]);
    const rung = await ctx.prisma.staffNotification.findMany({
      where: { kind: "folie_event_session.spaces_short" },
    });
    expect(rung).toHaveLength(1);
    expect(rung[0]?.body).toContain("3 billets, et 2 places");

    await choose(holder, 1, [small, large]).expect(204);
    expect(await fitOf(event.id)).toBe("fits");
    expect(await sweep()).toBe(0);
  });

  it("une date suit son événement récurrent, jusqu'à avoir son propre choix", async () => {
    const venueId = await venueOf(ctx, await readyEvent(ctx, arcs, image));
    const [ground, workshop] = [
      await space(venueId, "Folie Ground", 120),
      await space(venueId, "L'Atelier", 40),
    ];
    const created = await ctx
      .asSub(ADMIN)
      .post(RECURRING)
      .set(INTENT_KEY, freshIntent())
      .send({
        legalEntityId: arcs,
        title: { fr: "Cours de sport" },
        venueId,
        periods: [{ startsOn: PARTY_DAY, endsOn: PARTY_DAY }],
        exceptions: [],
        everyWeeks: 1,
        slots: [
          {
            weekdays: [weekdayOf(PARTY_DAY)],
            startTime: "09:30",
            durationMinutes: 60,
            doorsMinutesBefore: 10,
            capacity: 20,
            themeIds: [],
          },
        ],
        opensMinutesBefore: 60,
        ticketTypes: [],
      })
      .expect(201);
    const series = `${RECURRING}/${jsonBody<{ id: string }>(created).id}`;
    const calendar = async () =>
      jsonBody<FolieEventRecurringCalendarView>(
        await ctx.asSub(ADMIN).get(`${series}/calendar`).expect(200),
      );
    await ctx
      .asSub(ADMIN)
      .post(`${series}/prepare`)
      .set(INTENT_KEY, freshIntent())
      .send({ version: (await calendar()).version })
      .expect(204);
    const dateId = (await calendar()).days.flatMap(({ date }) => date?.id ?? [])[0];
    const date = `${EVENTS}/${dateId ?? "aucune"}`;

    await choose(series, 0, [ground]).expect(204);
    expect(await spacesOf(date)).toMatchObject({ follows: true, version: 0 });
    expect(chosen(await spacesOf(date))).toEqual(["Folie Ground"]);
    await choose(date, 0, [workshop]).expect(204);
    await choose(series, 1, []).expect(204);
    expect(chosen(await spacesOf(date))).toEqual(["L'Atelier"]);
    await choose(date, 1, null).expect(204);
    expect(chosen(await spacesOf(date))).toEqual([]);
    await choose(series, 2, null).expect(400);
  });

  /** Régression : la copie perdait les espaces, et sa jauge redevenait celle de tout le lieu. */
  it("la copie se tient au même endroit et garde son besoin de plan ; ailleurs, rien ne suit", async () => {
    const event = await readyEvent(ctx, arcs, image);
    const venueId = await venueOf(ctx, event);
    const [ground, workshop] = [
      await space(venueId, "Folie Ground", 120),
      await space(venueId, "L'Atelier", 40),
    ];
    await choose(`${EVENTS}/${event.id}`, 0, [ground, workshop]).expect(204);
    const held = await read(ctx, event.id);
    await put(ctx, event.id, "details", {
      version: held.version,
      title: held.title,
      text: held.text,
      slug: held.slug,
      opensAt: held.opensAt,
      posterUrl: held.posterUrl,
      themeId: held.theme?.id ?? null,
      venueId,
      needsSeatingPlan: true,
    }).expect(204);
    await ctx.asSub(ADMIN).post(`${ROOMS}/${workshop}/archive`).send({ version: 1 }).expect(204);

    const copyTo = async (legalEntityId: string, target: string | null) => {
      const copied = await ctx
        .asSub(ADMIN)
        .post(`${EVENTS}/${event.id}/duplicate`)
        .set(INTENT_KEY, freshIntent())
        .send({ legalEntityId, day: PARTY_DAY, venueId: target })
        .expect(201);
      return jsonBody<{ id: string }>(copied).id;
    };
    const same = await copyTo(arcs, null);
    expect(await spacesOf(`${EVENTS}/${same}`)).toMatchObject({ version: 1, follows: false });
    expect(chosen(await spacesOf(`${EVENTS}/${same}`))).toEqual(["Folie Ground"]);
    expect((await read(ctx, same)).needsSeatingPlan).toBe(true);

    const other = await venueOf(ctx, await readyEvent(ctx, isere, image));
    await space(other, "Ailleurs", 40);
    const abroad = await copyTo(isere, other);
    expect(chosen(await spacesOf(`${EVENTS}/${abroad}`))).toEqual([]);
  });

  it("un espace d'un autre lieu se refuse, et une autre société ne voit rien", async () => {
    const event = await readyEvent(ctx, arcs, image);
    const other = await readyEvent(ctx, arcs, image);
    const elsewhere = await space(await venueOf(ctx, other), "Ailleurs", 40);
    await choose(`${EVENTS}/${event.id}`, 0, [elsewhere]).expect(409);

    // Marie ne gère que les Arcs.
    const foreign = await readyEvent(ctx, isere, image);
    const path = `${EVENTS}/${foreign.id}/spaces`;
    await ctx.asSub(MARIE_SUB).get(path).expect(404);
    await ctx.asSub(MARIE_SUB).put(path).send({ spaceIds: [], version: 0 }).expect(404);
  });
});
