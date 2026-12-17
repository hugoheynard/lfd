/**
 * E2E des **rendez-vous** de Folie Event (`plan-e1.md`, lot E1.5) : le
 * calendrier, la préparation des dates, les jours sautés, ajoutés, à thème.
 *
 * Le vrai Postgres prouve les verrous : préparer deux fois à la fois, préparer
 * pendant qu'on saute, deux rendez-vous qui tirent leurs numéros ensemble.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import type {
  EventSummaryView,
  EventView,
} from "../src/folie-event/programme/event/application/event.views.js";
import type {
  CalendarDayView,
  RecurringCalendarView,
  RecurringEventView,
} from "../src/folie-event/programme/recurring/application/recurring-event.views.js";
import { SchemaOpsCounter } from "../src/platform/database/schema-ops.counter.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { EVENT_ROOT, eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const EVENTS = `${EVENT_ROOT}/events`;
const RECURRING = `${EVENT_ROOT}/recurring-events`;
const FIRST = addDays(instantToLocal(new Date()).day, 7);
const WEEKS = 6;
const day = (week: number) => addDays(FIRST, week * 7);
const THREE_WEEKS = 3 * 7 * 24 * 60;
/** Verrous, lectures, réservation des numéros et écritures en lot : jamais par date. */
const MAX_PREPARE_OPERATIONS = 20;

let ctx: E2eContext;
let arcs: string;
let isere: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
});

const admin = () => ctx.asSub("staff-e2e");
const marie = () => ctx.asSub(MARIE_SUB);
const post = (path: string, body: object, as = admin) =>
  as().post(path).set(INTENT_KEY, freshIntent()).send(body);
async function created(path: string, body: object): Promise<string> {
  return jsonBody<{ id: string }>(await post(path, body).expect(201)).id;
}
const venue = (legalEntityId: string) =>
  created(`${EVENT_ROOT}/venues`, {
    legalEntityId,
    name: "La Terrasse",
    address: {
      line1: "Front de neige",
      line2: "",
      postalCode: "73700",
      city: "Bourg",
      countryCode: "FR",
    },
    maxAttendance: 800,
  });
const theme = (name: string, posterUrl: string | null = null, legalEntityId = arcs) =>
  created(`${EVENT_ROOT}/themes`, {
    legalEntityId,
    name,
    posterUrl,
    text: { fr: `Venez en ${name}` },
  });

async function recurring(over: object = {}, legalEntityId = arcs): Promise<string> {
  return created(RECURRING, {
    legalEntityId,
    title: { fr: "Les jeudis" },
    venueId: await venue(legalEntityId),
    startsOn: FIRST,
    endsOn: day(WEEKS - 1),
    everyWeeks: 1,
    startTime: "18:00",
    durationMinutes: 300,
    doorsMinutesBefore: 30,
    capacity: 500,
    opensMinutesBefore: THREE_WEEKS,
    themeIds: [],
    ticketTypes: [
      {
        name: { fr: "Entrée libre" },
        priceCents: 0,
        quota: 400,
        maxPerOrder: 6,
        salesOpenMinutesBefore: null,
        salesCloseMinutesBefore: 60,
      },
    ],
    ...over,
  });
}
async function calendar(id: string): Promise<RecurringCalendarView> {
  return jsonBody<RecurringCalendarView>(
    await admin().get(`${RECURRING}/${id}/calendar`).expect(200),
  );
}
async function dayOf(id: string, which: string): Promise<CalendarDayView> {
  const found = (await calendar(id)).days.find((view) => view.day === which);
  if (found === undefined) {
    throw new Error(`le ${which} n'est pas au calendrier`);
  }
  return found;
}
async function dateId(id: string, which: string): Promise<string> {
  return (await dayOf(id, which)).date?.id ?? "";
}
async function event(id: string): Promise<EventView> {
  return jsonBody<EventView>(await admin().get(`${EVENTS}/${id}`).expect(200));
}
const prepare = (id: string, version: number, as = admin) =>
  as().post(`${RECURRING}/${id}/prepare`).send({ version });
const gesture = (id: string, which: string, verb: string, body: object, as = admin) =>
  as().post(`${RECURRING}/${id}/days/${which}/${verb}`).send(body);
const chooseTheme = (id: string, which: string, body: object, as = admin) =>
  as().put(`${RECURRING}/${id}/days/${which}/theme`).send(body);
async function rewrite(id: string, text: string): Promise<void> {
  const { title, posterUrl, slug, opensAt, version, ...view } = await event(id);
  const choices = { venueId: view.venue?.id ?? null, themeId: view.theme?.id ?? null };
  await admin()
    .put(`${EVENTS}/${id}/details`)
    .send({ title, text: { fr: text }, posterUrl, slug, opensAt, version, ...choices })
    .expect(204);
}
const facts = (verb: string) =>
  ctx.prisma.activityEvent.findMany({ where: { type: `folie_event_recurring_event.${verb}` } });

describe("Folie Event — les rendez-vous", () => {
  it("montre toutes les dates avant de les créer, puis les prépare, complètes", async () => {
    const image = await poster(ctx, 941);
    const [disco, rock] = [await theme("Disco", image), await theme("Rock")];
    const id = await recurring({ themeIds: [disco, rock] });
    const before = await calendar(id);
    expect(before.days.map((view) => [view.day, view.theme?.name, view.date])).toEqual(
      Array.from({ length: WEEKS }, (_, i) => [day(i), i % 2 === 0 ? "Disco" : "Rock", null]),
    );
    await prepare(id, 1).expect(204);
    await prepare(id, 1).expect(204);

    const first = await event(await dateId(id, FIRST));
    expect(first).toMatchObject({
      slug: `les-jeudis-${FIRST}`,
      status: "draft",
      version: 1,
      posterUrl: image,
      text: { fr: "Venez en Disco" },
      theme: { name: "Disco" },
      venue: { name: "La Terrasse" },
      origin: { recurringEventId: id, day: FIRST, handEdited: false },
      opensAt: { day: addDays(FIRST, -21), time: "18:00" },
      sessions: [{ day: FIRST, startTime: "18:00", durationMinutes: 300, capacity: 500 }],
      ticketTypes: [{ quota: 400, salesCloseAt: { day: FIRST, time: "17:00" } }],
    });
    const [fact, ...others] = await facts("prepared");
    expect(others).toEqual([]);
    expect(fact?.payload).toMatchObject({ count: WEEKS, firstDay: FIRST, legalEntityId: arcs });
    const list = await admin().get(`${EVENTS}?recurringEventId=${id}`).expect(200);
    expect(jsonBody<readonly EventSummaryView[]>(list)).toHaveLength(WEEKS);
    const view = await admin().get(`${RECURRING}/${id}`).expect(200);
    expect(jsonBody<RecurringEventView>(view).rotation.map(({ name }) => name)).toEqual([
      "Disco",
      "Rock",
    ]);
  });

  it("saute puis reprend : le même événement, le même numéro, ranimé", async () => {
    const id = await recurring();
    await prepare(id, 1).expect(204);
    const { date } = await dayOf(id, day(1));
    await gesture(id, day(1), "skip", { version: 1 }).expect(204);
    await gesture(id, day(1), "skip", { version: 1 }).expect(204);
    expect(await dayOf(id, day(1))).toMatchObject({
      skipped: true,
      date: { id: date?.id, status: "archived" },
    });
    await prepare(id, 2).expect(204);
    const archived = date?.id ?? "";
    await admin().post(`${EVENTS}/${archived}/restore`).send({ version: 2 }).expect(409);
    await gesture(id, day(1), "resume", { version: 2 }).expect(204);
    expect(await dayOf(id, day(1))).toMatchObject({
      skipped: false,
      date: { id: date?.id, number: date?.number, status: "draft", handEdited: false },
    });
    expect(await facts("day_skipped")).toHaveLength(1);
  });

  it("une date retouchée ne se saute qu'après confirmation, et revient telle quelle", async () => {
    const id = await recurring();
    await prepare(id, 1).expect(204);
    const touched = await dateId(id, day(2));
    await rewrite(touched, "Spécial Noël");
    const stamp = await ctx.prisma.folieEventEvent.findUniqueOrThrow({ where: { id: touched } });
    expect(stamp.handEditedAt).not.toBeNull();
    await gesture(id, day(2), "skip", { version: 1 }).expect(409);
    expect(await dayOf(id, day(2))).toMatchObject({ skipped: false, date: { handEdited: true } });
    await gesture(id, day(2), "skip", { version: 1, evenIfEdited: true }).expect(204);
    await gesture(id, day(2), "resume", { version: 2 }).expect(204);
    expect(await event(touched)).toMatchObject({ text: { fr: "Spécial Noël" }, status: "draft" });
  });

  it("une date publiée ou annulée refuse le saut, et le calendrier ne bouge pas", async () => {
    const id = await recurring({ themeIds: [await theme("Disco", await poster(ctx, 942))] });
    await prepare(id, 1).expect(204);
    const live = await dateId(id, day(1));
    const number = (await event(live)).number;
    await admin().post(`${EVENTS}/${live}/publish`).send({ version: 1 }).expect(204);
    const force = { version: 1, evenIfEdited: true };
    expect((await gesture(id, day(1), "skip", force).expect(409)).text).toContain(number);
    await chooseTheme(id, day(1), { ...force, themeId: await theme("Rock") }).expect(409);
    await admin()
      .post(`${EVENTS}/${live}/cancel`)
      .send({ version: 2, reason: "Tempête" })
      .expect(204);
    await gesture(id, day(1), "skip", force).expect(409);
    expect(await calendar(id)).toMatchObject({ version: 1 });
    expect(await dayOf(id, day(1))).toMatchObject({ date: { number, status: "cancelled" } });
  });

  it("le thème d'un jour se recopie sur une date intacte, et sur une retouchée à la demande", async () => {
    const [disco, rock] = [await theme("Disco"), await theme("Rock")];
    const id = await recurring({ themeIds: [disco] });
    await prepare(id, 1).expect(204);
    const body = { version: 1, themeId: rock };
    await chooseTheme(id, day(1), body).expect(204);
    await chooseTheme(id, day(1), body).expect(204);
    expect(await event(await dateId(id, day(1)))).toMatchObject({ text: { fr: "Venez en Rock" } });
    expect(await dayOf(id, day(1))).toMatchObject({ theme: { name: "Rock", chosenByHand: true } });

    const touched = await dateId(id, day(2));
    await rewrite(touched, "À nous");
    await chooseTheme(id, day(2), { version: 2, themeId: rock }).expect(204);
    expect(await event(touched)).toMatchObject({
      text: { fr: "À nous" },
      theme: { name: "Disco" },
    });
    await chooseTheme(id, day(2), { version: 2, themeId: rock, evenIfEdited: true }).expect(409);
    await chooseTheme(id, day(2), { version: 3, themeId: rock, evenIfEdited: true }).expect(204);
    expect(await event(touched)).toMatchObject({ text: { fr: "Venez en Rock" } });
    expect(await facts("day_theme_chosen")).toHaveLength(3);
    await chooseTheme(id, day(1), {
      version: 3,
      themeId: await theme("Ailleurs", null, isere),
    }).expect(409);
  });

  it("ajoute un samedi, et ne prépare que lui ; une date déplacée ne libère pas son jour", async () => {
    const id = await recurring();
    await prepare(id, 1).expect(204);
    const extra = addDays(day(1), 2);
    await gesture(id, extra, "add", { version: 1 }).expect(204);
    await gesture(id, day(1), "add", { version: 2 }).expect(409);
    await gesture(id, addDays(day(WEEKS), 30), "add", { version: 2 }).expect(409);
    await gesture(id, "demain", "skip", { version: 2 }).expect(409);

    const moved = await dateId(id, day(3));
    const friday = addDays(day(3), 1);
    const { sessions } = await event(moved);
    const session = { startTime: "18:00", durationMinutes: 300, doorsMinutesBefore: 30 };
    await admin()
      .put(`${EVENTS}/${moved}/sessions`)
      .send({
        version: 1,
        sessions: [{ id: sessions[0]?.id, day: friday, capacity: 500, ...session }],
      })
      .expect(204);
    await prepare(id, 2).expect(204);
    expect(await ctx.prisma.folieEventEvent.count({ where: { recurringEventId: id } })).toBe(
      WEEKS + 1,
    );
    expect(await dayOf(id, extra)).toMatchObject({ added: true, date: { status: "draft" } });
    expect(await dayOf(id, day(3))).toMatchObject({ date: { id: moved, movedTo: friday } });
  });

  it("préparer deux fois à la fois ne crée rien en double ; deux rendez-vous se partagent les numéros", async () => {
    const [one, two] = [await recurring(), await recurring({ title: { fr: "Les jeudis" } }, isere)];
    const answers = await Promise.all([
      prepare(one, 1),
      prepare(one, 1),
      prepare(two, 1),
      prepare(two, 1),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([204, 204, 204, 204]);
    const rows = await ctx.prisma.folieEventEvent.findMany({ select: { number: true } });
    expect(rows).toHaveLength(2 * WEEKS);
    expect(new Set(rows.map(({ number }) => number)).size).toBe(2 * WEEKS);
  });

  it("préparer pendant qu'on saute ne laisse jamais un brouillon sur un jour sauté", async () => {
    for (let round = 0; round < 4; round += 1) {
      const id = await recurring({ title: { fr: `Tour ${String(round)}` } });
      const [prepared, skipped] = await Promise.all([
        prepare(id, 1),
        gesture(id, day(1), "skip", { version: 1 }),
      ]);
      expect(skipped.status).toBe(204);
      expect([204, 409]).toContain(prepared.status);
      const { date } = await dayOf(id, day(1));
      expect(date === null || date.status === "archived").toBe(true);
    }
  });

  it("une saison entière se prépare en un nombre de requêtes qui n'en dépend pas", async () => {
    const id = await recurring({ endsOn: day(52) });
    const counter = ctx.app.get(SchemaOpsCounter);
    const before = counter.total();
    await prepare(id, 1).expect(204);
    expect(counter.total() - before).toBeLessThan(MAX_PREPARE_OPERATIONS);
    expect((await calendar(id)).days.filter(({ date }) => date !== null)).toHaveLength(53);
  });

  it("la base refuse deux événements d'un même jour, une origine changée, une archive sans raison", async () => {
    const id = await recurring();
    await prepare(id, 1).expect(204);
    const [a, b] = [await dateId(id, day(0)), await dateId(id, day(1))];
    const { folieEventEvent: events } = ctx.prisma;
    const row = await events.findUniqueOrThrow({ where: { id: a } });
    const twin = { id: "jumeau", number: "EV-2099-0001", legalEntityId: arcs, title: { fr: "x" } };
    await expect(
      events.create({ data: { ...twin, recurringEventId: id, originDay: row.originDay } }),
    ).rejects.toThrow();
    await expect(
      events.update({ where: { id: b }, data: { originDay: null, recurringEventId: null } }),
    ).rejects.toThrow();
    await expect(
      events.update({ where: { id: b }, data: { status: "archived" } }),
    ).rejects.toThrow();
  });

  it("le mur tient sur chaque route", async () => {
    const id = await recurring({}, isere);
    await prepare(id, 1).expect(204);
    expect(jsonBody(await marie().get(RECURRING).expect(200))).toEqual([]);
    await marie().get(`${RECURRING}/${id}`).expect(404);
    await marie().get(`${RECURRING}/${id}/calendar`).expect(404);
    await prepare(id, 1, marie).expect(404);
    for (const verb of ["skip", "resume", "add"]) {
      await gesture(id, day(1), verb, { version: 1 }, marie).expect(404);
    }
    await chooseTheme(id, day(1), { version: 1, themeId: null }, marie).expect(404);
    const list = await marie().get(`${EVENTS}?recurringEventId=${id}`).expect(200);
    expect(jsonBody(list)).toEqual([]);
    const body = { startsOn: FIRST, endsOn: FIRST, everyWeeks: 1, startTime: "18:00" };
    const numbers = { durationMinutes: 60, doorsMinutesBefore: 0, capacity: 10 };
    await post(
      RECURRING,
      {
        ...body,
        ...numbers,
        legalEntityId: arcs,
        title: { fr: "x" },
        venueId: await venue(isere),
        opensMinutesBefore: null,
        themeIds: [],
        ticketTypes: [],
      },
      marie,
    ).expect(404);
  });
});
