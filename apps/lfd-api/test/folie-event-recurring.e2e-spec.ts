/**
 * E2E des **rendez-vous** de Folie Event (`plan-e1.md`, lot E1.5) : le
 * calendrier, la préparation des dates, les jours sautés, ajoutés, à thème.
 *
 * Le vrai Postgres prouve les verrous : préparer deux fois à la fois, préparer
 * pendant qu'on saute, deux rendez-vous qui tirent leurs numéros ensemble.
 */
import type {
  FolieEventCalendarDayView,
  FolieEventEventSummaryView,
  FolieEventEventView,
  FolieEventRecurringCalendarView,
  FolieEventRecurringEventView,
  FolieEventRecurringPreviewView,
} from "@lfd/backoffice-contracts";
import { addDays, instantToLocal } from "@lfd/contracts";

import { SchemaOpsCounter } from "../src/platform/database/schema-ops.counter.js";
import { weekdayOf } from "../src/folie-event/programme/recurring/domain/services/recurring-calendar.js";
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
/** Elle relit aussi le rendez-vous avant d'envoyer, comme l'écran. */
const MAX_CHANGE_OPERATIONS = 28;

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

interface PlanOver {
  /** Une seule période, sans exception ; `periods` les dit autrement. */
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly startTime?: string;
  readonly themeIds?: readonly (string | undefined)[];
  /** Le créneau en place, que l'écran renvoie. */
  readonly slotId?: string | undefined;
  readonly [other: string]: unknown;
}

/** Les réglages d'un rendez-vous d'un seul créneau, tels que l'écran les envoie. */
function plan(venueId: string, over: PlanOver = {}) {
  const { startTime = "18:00", themeIds = [], slotId, ...others } = over;
  const { startsOn = FIRST, endsOn = day(WEEKS - 1), ...rest } = others;
  return {
    title: { fr: "Les jeudis" },
    venueId,
    periods: [{ startsOn, endsOn }],
    exceptions: [],
    everyWeeks: 1,
    slots: [
      {
        ...(slotId === undefined ? {} : { id: slotId }),
        weekdays: [weekdayOf(startsOn)],
        startTime,
        durationMinutes: 300,
        doorsMinutesBefore: 30,
        capacity: 500,
        themeIds,
      },
    ],
    opensMinutesBefore: THREE_WEEKS,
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
    ...rest,
  };
}
/** Le premier créneau de chaque rendez-vous créé : les gestes d'un jour le nomment. */
const firstSlot = new Map<string, string>();
async function recurring(over: PlanOver = {}, legalEntityId = arcs): Promise<string> {
  const id = await created(RECURRING, { legalEntityId, ...plan(await venue(legalEntityId), over) });
  const [slot] = (await view(id)).slots;
  firstSlot.set(id, slot?.id ?? "");
  return id;
}
async function view(id: string): Promise<FolieEventRecurringEventView> {
  const answer = await admin().get(`${RECURRING}/${id}`).expect(200);
  return jsonBody<FolieEventRecurringEventView>(answer);
}
async function calendar(id: string): Promise<FolieEventRecurringCalendarView> {
  return jsonBody<FolieEventRecurringCalendarView>(
    await admin().get(`${RECURRING}/${id}/calendar`).expect(200),
  );
}
async function dayOf(id: string, which: string): Promise<FolieEventCalendarDayView> {
  const found = (await calendar(id)).days.find((shown) => shown.day === which);
  if (found === undefined) {
    throw new Error(`le ${which} n'est pas au calendrier`);
  }
  return found;
}
async function dateId(id: string, which: string): Promise<string> {
  return (await dayOf(id, which)).date?.id ?? "";
}
async function event(id: string): Promise<FolieEventEventView> {
  return jsonBody<FolieEventEventView>(await admin().get(`${EVENTS}/${id}`).expect(200));
}
const prepare = (id: string, version: number, as = admin) =>
  as().post(`${RECURRING}/${id}/prepare`).send({ version });
const gesture = (
  id: string,
  which: string,
  verb: string,
  body: object,
  as = admin,
  slotId = firstSlot.get(id) ?? "",
) => as().post(`${RECURRING}/${id}/slots/${slotId}/days/${which}/${verb}`).send(body);
const chooseTheme = (id: string, which: string, body: object, as = admin) =>
  as()
    .put(`${RECURRING}/${id}/slots/${firstSlot.get(id) ?? ""}/days/${which}/theme`)
    .send(body);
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

async function venueOf(id: string): Promise<string> {
  return (await view(id)).venue.id;
}
/** Le plan que l'écran renvoie : le créneau et les tarifs en place gardent leur identifiant. */
async function planOf(id: string, over: PlanOver) {
  const { venue: held, ticketTypes, slots } = await view(id);
  return plan(held.id, { slotId: slots[0]?.id, ticketTypes, ...over });
}
async function preview(
  id: string,
  version: number,
  over: PlanOver,
): Promise<FolieEventRecurringPreviewView> {
  const body = { ...(await planOf(id, over)), version };
  const answer = await admin().post(`${RECURRING}/${id}/preview`).send(body).expect(200);
  return jsonBody<FolieEventRecurringPreviewView>(answer);
}
/** Valide exactement ce que l'aperçu a montré. */
async function change(id: string, over: PlanOver, seen: FolieEventRecurringPreviewView) {
  const dates = [...seen.updated, ...seen.setAside, ...seen.kept, ...seen.blocking];
  const body = {
    ...(await planOf(id, over)),
    version: seen.version,
    dates: dates.map(({ id: dateOf, version }) => ({ id: dateOf, version })),
  };
  return admin().put(`${RECURRING}/${id}`).send(body);
}
const daysIn = (dates: readonly { readonly day: string | null }[]) => dates.map((d) => d.day);

describe("Folie Events — les rendez-vous", () => {
  it("montre toutes les dates avant de les créer, puis les prépare, complètes", async () => {
    const image = await poster(ctx, 941);
    const [disco, rock] = [await theme("Disco", image), await theme("Rock")];
    const rules = { minimumAge: 18, entryConditions: { fr: "Tenue correcte" } };
    const id = await recurring({ themeIds: [disco, rock], ...rules });
    const before = await calendar(id);
    expect(before.days.map((shown) => [shown.day, shown.theme?.name, shown.date])).toEqual(
      Array.from({ length: WEEKS }, (_, i) => [day(i), i % 2 === 0 ? "Disco" : "Rock", null]),
    );
    await prepare(id, 1).expect(204);
    await prepare(id, 1).expect(204);

    const first = await event(await dateId(id, FIRST));
    expect(first).toMatchObject({
      ...rules,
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
    expect(jsonBody<readonly FolieEventEventSummaryView[]>(list)).toHaveLength(WEEKS);
    const [slot] = (await view(id)).slots;
    expect(slot?.rotation.map(({ name }) => name)).toEqual(["Disco", "Rock"]);
  });

  it("un âge et un plan de table changés après coup suivent sur chaque date, et au journal", async () => {
    const id = await recurring({ minimumAge: 16, entryConditions: { fr: "Tenue correcte" } });
    await prepare(id, 1).expect(204);
    const over = {
      minimumAge: 18,
      entryConditions: null,
      needsSeatingPlan: true,
      sellsAfterStart: true,
    };
    expect((await change(id, over, await preview(id, 1, over))).status).toBe(204);
    expect(await event(await dateId(id, day(1)))).toMatchObject(over);
    const [fact] = await facts("changed");
    expect(fact?.payload).toMatchObject({
      changes: {
        minimumAge: { from: 16, to: 18 },
        entryConditions: { from: { fr: "Tenue correcte" }, to: null },
        needsSeatingPlan: { from: false, to: true },
        sellsAfterStart: { from: false, to: true },
      },
    });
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
      events.create({
        data: {
          ...twin,
          recurringEventId: id,
          originSlotId: row.originSlotId,
          originDay: row.originDay,
        },
      }),
    ).rejects.toThrow();
    await expect(
      events.update({
        where: { id: b },
        data: { originDay: null, originSlotId: null, recurringEventId: null },
      }),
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
    const settings = { ...plan(await venueOf(id)), version: 1 };
    await marie().post(`${RECURRING}/${id}/preview`).send(settings).expect(404);
    await marie()
      .put(`${RECURRING}/${id}`)
      .send({ ...settings, dates: [] })
      .expect(404);
    for (const verb of ["skip", "resume", "add"]) {
      await gesture(id, day(1), verb, { version: 1 }, marie).expect(404);
    }
    await chooseTheme(id, day(1), { version: 1, themeId: null }, marie).expect(404);
    const list = await marie().get(`${EVENTS}?recurringEventId=${id}`).expect(200);
    expect(jsonBody(list)).toEqual([]);
    await post(RECURRING, { legalEntityId: arcs, ...plan(await venue(isere)) }, marie).expect(404);
  });
});

describe("Folie Events — modifier un rendez-vous", () => {
  const LATER = { startTime: "20:00" };

  it("l'aperçu montre sans rien écrire, la validation fait exactement cela", async () => {
    const image = await poster(ctx, 943);
    const id = await recurring({ themeIds: [await theme("Disco", image)] });
    const rotation = { themeIds: [(await calendar(id)).days[0]?.theme?.id] };
    await prepare(id, 1).expect(204);
    const [touched, live] = [await dateId(id, day(1)), await dateId(id, day(2))];
    await rewrite(touched, "À nous");
    await admin().post(`${EVENTS}/${live}/publish`).send({ version: 1 }).expect(204);

    const over = { ...LATER, ...rotation };
    const seen = await preview(id, 1, over);
    expect(daysIn(seen.updated)).toEqual([day(0), day(3), day(4), day(5)]);
    expect(seen.kept.map(({ day: on, reason }) => [on, reason])).toEqual([
      [day(1), "hand_edited"],
      [day(2), "published"],
    ]);
    expect(seen).toMatchObject({ setAside: [], blocking: [], daysToPrepare: [] });
    const first = await dateId(id, day(0));
    expect(await event(first)).toMatchObject({ version: 1, sessions: [{ startTime: "18:00" }] });

    const before = await event(first);
    expect((await change(id, over, seen)).status).toBe(204);
    expect((await change(id, over, seen)).status).toBe(204);
    const after = await event(first);
    expect(after).toMatchObject({
      version: 2,
      number: before.number,
      slug: before.slug,
      posterUrl: image,
      sessions: [{ id: before.sessions[0]?.id, startTime: "20:00" }],
      ticketTypes: [{ id: before.ticketTypes[0]?.id, salesCloseAt: { day: FIRST, time: "19:00" } }],
      origin: { handEdited: false },
    });
    expect(await event(touched)).toMatchObject({
      text: { fr: "À nous" },
      sessions: [{ startTime: "18:00" }],
    });
    expect(await event(live)).toMatchObject({
      status: "published",
      sessions: [{ startTime: "18:00" }],
    });
    const [fact, ...others] = await facts("changed");
    expect(others).toEqual([]);
    expect(fact?.payload).toMatchObject({
      updatedDates: 4,
      setAsideDates: 0,
      changes: {
        slots: {
          from: expect.stringContaining("18:00, 300 min") as string,
          to: expect.stringContaining("20:00, 300 min") as string,
        },
      },
    });
  });

  it("modifier un thème ne change pas les dates, même si le rendez-vous change ensuite", async () => {
    const disco = await theme("Disco");
    const id = await recurring({ themeIds: [disco] });
    await prepare(id, 1).expect(204);
    await admin()
      .put(`${EVENT_ROOT}/themes/${disco}`)
      .send({ name: "Disco", posterUrl: null, text: { fr: "Nouveau texte" }, version: 1 })
      .expect(204);
    const over = { ...LATER, themeIds: [disco] };
    expect((await change(id, over, await preview(id, 1, over))).status).toBe(204);
    expect(await event(await dateId(id, FIRST))).toMatchObject({ text: { fr: "Venez en Disco" } });
  });

  it("une date changée, apparue ou disparue depuis l'aperçu : tout est refusé, rien n'est écrit", async () => {
    const id = await recurring();
    const none = await preview(id, 1, LATER);
    expect(none.updated).toEqual([]);
    expect(none.daysToPrepare).toHaveLength(WEEKS);
    await prepare(id, 1).expect(204);
    const appeared = await change(id, LATER, none);
    expect(appeared.status).toBe(409);
    expect(appeared.text).toContain("relancez l'aperçu");

    const seen = await preview(id, 1, LATER);
    await rewrite(await dateId(id, day(2)), "Entre-temps");
    expect((await change(id, LATER, seen)).status).toBe(409);

    const again = await preview(id, 1, LATER);
    await gesture(id, day(3), "skip", { version: 1 }).expect(204);
    expect((await change(id, LATER, again)).status).toBe(409);
    expect((await change(id, LATER, { ...again, version: 2 })).status).toBe(409);
    expect(await event(await dateId(id, FIRST))).toMatchObject({ version: 1 });
    expect(await calendar(id)).toMatchObject({ version: 2 });
    expect(await facts("changed")).toEqual([]);
  });

  it("raccourcir puis rallonger : les mêmes événements reviennent, au réglage du moment", async () => {
    const id = await recurring();
    await prepare(id, 1).expect(204);
    const gone = (await dayOf(id, day(4))).date;
    const shorter = { endsOn: day(3) };
    const seen = await preview(id, 1, shorter);
    expect(daysIn(seen.setAside)).toEqual([day(4), day(5)]);
    expect(seen.updated).toEqual([]);
    expect((await change(id, shorter, seen)).status).toBe(204);
    expect((await calendar(id)).days).toHaveLength(4);
    const aside = await event(gone?.id ?? "");
    expect(aside.status).toBe("archived");

    const back = await preview(id, 2, LATER);
    expect(daysIn(back.daysToPrepare)).toEqual([day(4), day(5)]);
    expect((await change(id, LATER, back)).status).toBe(204);
    expect(await dayOf(id, day(4))).toMatchObject({ date: null });
    await gesture(id, day(5), "skip", { version: 3 }).expect(204);
    await prepare(id, 4).expect(204);
    expect(await dayOf(id, day(4))).toMatchObject({
      date: { id: gone?.id, number: gone?.number, status: "draft" },
    });
    expect(await event(gone?.id ?? "")).toMatchObject({ sessions: [{ startTime: "20:00" }] });
    expect(await dayOf(id, day(5))).toMatchObject({ skipped: true, date: { status: "archived" } });
    expect(await ctx.prisma.folieEventEvent.count()).toBe(WEEKS);
  });

  it("raccourcir est refusé tant qu'une date publiée ou retouchée sortirait ; l'annulée reste visible", async () => {
    const id = await recurring({ themeIds: [await theme("Disco", await poster(ctx, 944))] });
    const themeIds = [(await calendar(id)).days[0]?.theme?.id];
    await prepare(id, 1).expect(204);
    const [live, touched] = [await dateId(id, day(4)), await dateId(id, day(5))];
    await admin().post(`${EVENTS}/${live}/publish`).send({ version: 1 }).expect(204);
    await rewrite(touched, "À nous");
    const shorter = { endsOn: day(3), themeIds };
    const seen = await preview(id, 1, shorter);
    expect(seen.blocking.map(({ reason }) => reason)).toEqual(["published", "hand_edited"]);
    const refusal = await change(id, shorter, seen);
    expect(refusal.status).toBe(409);
    for (const blocked of [live, touched]) {
      expect(refusal.text).toContain((await event(blocked)).number);
    }
    await admin()
      .post(`${EVENTS}/${live}/cancel`)
      .send({ version: 2, reason: "Neige" })
      .expect(204);
    await gesture(id, day(5), "skip", { version: 1, evenIfEdited: true }).expect(204);
    expect((await change(id, shorter, await preview(id, 2, shorter))).status).toBe(204);
    const { days } = await calendar(id);
    expect(days.map((shown) => [shown.day, shown.outOfPeriod])).toEqual([
      ...[0, 1, 2, 3].map((week) => [day(week), false]),
      [day(4), true],
    ]);
  });

  it("change de jour de semaine, de tarifs et de thèmes d'un coup", async () => {
    const [disco, rock] = [await theme("Disco"), await theme("Rock")];
    const id = await recurring({ themeIds: [disco, rock] });
    await prepare(id, 1).expect(204);
    const ticketTypes = [
      { name: { fr: "Libre" }, priceCents: 0, quota: null },
      { name: { fr: "Invité" }, priceCents: 0, quota: 50 },
    ].map((type) => ({
      ...type,
      maxPerOrder: 2,
      salesOpenMinutesBefore: null,
      salesCloseMinutesBefore: null,
    }));
    const two = { themeIds: [rock], ticketTypes };
    expect((await change(id, two, await preview(id, 1, two))).status).toBe(204);
    expect(await event(await dateId(id, FIRST))).toMatchObject({
      theme: { name: "Rock" },
      text: { fr: "Venez en Rock" },
      ticketTypes: [{ name: { fr: "Libre" } }, { name: { fr: "Invité" }, quota: 50 }],
    });
    const none = { themeIds: [], ticketTypes: [] };
    expect((await change(id, none, await preview(id, 2, none))).status).toBe(204);
    expect(await event(await dateId(id, FIRST))).toMatchObject({ theme: null, ticketTypes: [] });
    expect(await ctx.prisma.folieEventTicketType.count({ where: { archivedAt: null } })).toBe(0);

    const friday = { ...none, startsOn: addDays(FIRST, 1), endsOn: addDays(day(2), 1) };
    const seen = await preview(id, 3, friday);
    expect(seen.setAside).toHaveLength(WEEKS);
    expect(daysIn(seen.daysToPrepare)).toEqual([0, 1, 2].map((week) => addDays(day(week), 1)));
    expect((await change(id, friday, seen)).status).toBe(204);
    await prepare(id, 4).expect(204);
    expect((await calendar(id)).days.every(({ date }) => date?.status === "draft")).toBe(true);
  });

  it("préparer pendant qu'on modifie : tout ou rien, jamais une date aux anciens réglages", async () => {
    for (let round = 0; round < 4; round += 1) {
      const id = await recurring({ title: { fr: `Tour ${String(round)}` } });
      const over = { title: { fr: `Tour ${String(round)}` }, ...LATER };
      const seen = await preview(id, 1, over);
      const [prepared, changed] = await Promise.all([prepare(id, 1), change(id, over, seen)]);
      expect([prepared.status, changed.status].sort()).toEqual([204, 409]);
      const expected = changed.status === 204 ? null : "18:00";
      const { date } = await dayOf(id, FIRST);
      const held = date === null ? null : (await event(date.id)).sessions[0]?.startTime;
      expect(held).toBe(expected);
    }
  });

  it("une saison entière se modifie en un nombre de requêtes qui n'en dépend pas", async () => {
    const season = { endsOn: day(52) };
    const id = await recurring(season);
    await prepare(id, 1).expect(204);
    const over = { ...season, ...LATER };
    const seen = await preview(id, 1, over);
    expect(seen.updated).toHaveLength(53);
    const counter = ctx.app.get(SchemaOpsCounter);
    const before = counter.total();
    expect((await change(id, over, seen)).status).toBe(204);
    expect(counter.total() - before).toBeLessThan(MAX_CHANGE_OPERATIONS);
  });
});

describe("Folie Event — plusieurs créneaux", () => {
  const slot = (startTime: string, weekdays: readonly number[], over: object = {}) => ({
    weekdays,
    startTime,
    durationMinutes: 45,
    doorsMinutesBefore: 10,
    capacity: 400,
    themeIds: [],
    ...over,
  });
  /** Deux cours le même jour, le matin et le soir ; le soir aussi le lendemain. */
  const DAY = weekdayOf(FIRST);
  const NEXT = weekdayOf(addDays(FIRST, 1));
  const WEEK = { startsOn: FIRST, endsOn: addDays(FIRST, 6) };
  const cycling = () =>
    recurring({ ...WEEK, slots: [slot("09:30", [DAY]), slot("17:30", [DAY, NEXT])] });
  const shown = async (id: string) =>
    (await calendar(id)).days.map((at) => [at.day, at.startTime, at.date?.status ?? null]);

  it("prépare deux cours le même jour d'un coup, chacun à son adresse", async () => {
    const id = await cycling();
    await prepare(id, 1).expect(204);
    await prepare(id, 1).expect(204);
    expect(await shown(id)).toEqual([
      [FIRST, "09:30", "draft"],
      [FIRST, "17:30", "draft"],
      [addDays(FIRST, 1), "17:30", "draft"],
    ]);
    const dates = await ctx.prisma.folieEventEvent.findMany({
      where: { recurringEventId: id },
      include: { slugs: true, sessions: true },
    });
    expect(dates).toHaveLength(3);
    expect(new Set(dates.map(({ slugs }) => slugs[0]?.slug)).size).toBe(3);
    expect(dates.every(({ sessions }) => sessions.length === 1)).toBe(true);
  });

  it("sauter le cours du matin laisse celui du soir, et le journal dit l'heure", async () => {
    const id = await cycling();
    await prepare(id, 1).expect(204);
    await gesture(id, FIRST, "skip", { version: 1 }).expect(204);
    expect(await shown(id)).toEqual([
      [FIRST, "09:30", "archived"],
      [FIRST, "17:30", "draft"],
      [addDays(FIRST, 1), "17:30", "draft"],
    ]);
    const [fact] = await facts("day_skipped");
    expect(fact?.payload).toMatchObject({ day: FIRST, startTime: "09:30" });
    await gesture(id, FIRST, "skip", { version: 2 }, admin, "inconnu").expect(409);
  });

  it("changer un créneau ne touche que ses dates ; le retirer les écarte, publiée elle bloque", async () => {
    const id = await cycling();
    await prepare(id, 1).expect(204);
    const [morning, evening] = (await view(id)).slots.map((held) => held.id);
    const later = {
      ...WEEK,
      slots: [slot("10:00", [DAY], { id: morning }), slot("17:30", [DAY, NEXT], { id: evening })],
    };
    const seen = await preview(id, 1, later);
    expect(seen.updated.map((date) => [date.day, date.startTime])).toEqual([[FIRST, "10:00"]]);
    expect(seen.kept).toEqual([]);
    expect((await change(id, later, seen)).status).toBe(204);

    const only = { ...WEEK, slots: [slot("17:30", [DAY, NEXT], { id: evening })] };
    const gone = await preview(id, 2, only);
    expect(gone.setAside.map(({ day: on }) => on)).toEqual([FIRST]);
    expect((await change(id, only, gone)).status).toBe(204);
    expect(await shown(id)).toEqual([
      [FIRST, "17:30", "draft"],
      [addDays(FIRST, 1), "17:30", "draft"],
    ]);
    const held = await ctx.prisma.folieEventRecurringSlot.findMany({
      where: { recurringEventId: id, archivedAt: { not: null } },
    });
    expect(held.map((row) => row.id)).toEqual([morning]);
  });

  it("un club, un cours par créneau : chacun son nom, son texte et son affiche, et ils suivent", async () => {
    const [club, pump] = [await poster(ctx, 961), await poster(ctx, 962)];
    const id = await recurring({
      ...WEEK,
      title: { fr: "Folie Sport Club" },
      posterUrl: club,
      text: { fr: "Le club." },
      slots: [
        slot("09:30", [DAY], {
          title: { fr: "Folie Pump" },
          posterUrl: pump,
          text: { fr: "Du muscle." },
        }),
        slot("17:30", [DAY]),
      ],
    });
    await prepare(id, 1).expect(204);
    const [morning, evening] = (await calendar(id)).days.map(({ date }) => date?.id ?? "");
    expect(await event(morning ?? "")).toMatchObject({
      title: { fr: "Folie Pump" },
      slug: `folie-pump-${FIRST}`,
      posterUrl: pump,
      text: { fr: "Du muscle." },
      theme: null,
    });
    expect(await event(evening ?? "")).toMatchObject({
      title: { fr: "Folie Sport Club" },
      posterUrl: club,
      text: { fr: "Le club." },
    });

    const { slots, ...held } = await view(id);
    const over = {
      ...WEEK,
      title: held.title,
      posterUrl: club,
      text: { fr: "Le club, en mieux." },
      slots: slots.map(({ rotation: _rotation, ...each }) => ({ ...each, themeIds: [] })),
    };
    const seen = await preview(id, 1, over);
    expect(seen.updated.map(({ startTime }) => startTime)).toEqual(["17:30"]);
    expect((await change(id, over, seen)).status).toBe(204);
    expect(await event(evening ?? "")).toMatchObject({ text: { fr: "Le club, en mieux." } });
    expect(await event(morning ?? "")).toMatchObject({ text: { fr: "Du muscle." }, version: 1 });

    // La médiathèque sait qui la montre : le récurrent, et la date née de lui.
    const carriers = await ctx.asSub("staff-e2e").get("/media/carriers").query({ url: pump });
    expect(carriers.status).toBe(200);
    expect(carriers.text).toContain("folie_event_recurring_event");
    const unknown = { ...over, posterUrl: "https://ailleurs.test/x.jpg", version: 2 };
    const refused = await admin()
      .post(`${RECURRING}/${id}/preview`)
      .send({ ...(await planOf(id, unknown)), version: 2 });
    expect(refused.status).toBeGreaterThanOrEqual(400);
  });

  it("deux périodes et un « sauf » : le trou ne se prépare pas, l'exception écarte ses brouillons", async () => {
    const range = (from: number, to = from) => ({
      startsOn: addDays(FIRST, from),
      endsOn: addDays(FIRST, to),
    });
    const daily = [slot("10:00", [1, 2, 3, 4, 5, 6, 7])];
    // Envoyées dans le désordre : elles se rangent.
    const periods = [range(20, 22), range(0, 3)];
    const id = await recurring({ periods, slots: daily });
    await prepare(id, 1).expect(204);
    const offsets = async () =>
      (await calendar(id)).days.map(({ day: held }) => held).sort((a, b) => a.localeCompare(b));
    expect(await offsets()).toEqual([0, 1, 2, 3, 20, 21, 22].map((n) => addDays(FIRST, n)));
    const held = await view(id);
    expect(held).toMatchObject({
      startsOn: FIRST,
      endsOn: addDays(FIRST, 22),
      periods: [range(0, 3), range(20, 22)],
      exceptions: [],
    });

    const over = {
      periods: held.periods,
      exceptions: [range(2, 20)],
      slots: held.slots.map(({ rotation: _rotation, ...each }) => ({ ...each, themeIds: [] })),
    };
    const seen = await preview(id, 1, over);
    expect(seen.setAside).toHaveLength(3);
    expect((await change(id, over, seen)).status).toBe(204);
    expect(await offsets()).toEqual([0, 1, 21, 22].map((n) => addDays(FIRST, n)));

    // Avant d'enregistrer : l'aperçu le dit déjà.
    const crossed = await admin()
      .post(`${RECURRING}/${id}/preview`)
      .send({ ...plan(held.venue.id, { periods: [range(0, 3), range(3, 5)] }), version: 2 });
    expect(crossed.status).toBe(400);
    expect(crossed.text).toContain("chevauche");
  });

  it("la base refuse un créneau sans jour, et une date qui change de créneau", async () => {
    const id = await cycling();
    await prepare(id, 1).expect(204);
    const [morning, evening] = (await view(id)).slots.map((held) => held.id);
    await expect(
      ctx.prisma.folieEventRecurringSlot.update({
        where: { id: morning ?? "" },
        data: { weekdays: [] },
      }),
    ).rejects.toThrow();
    await expect(
      ctx.prisma.folieEventEvent.updateMany({
        where: { originSlotId: morning ?? "" },
        data: { originSlotId: evening ?? "" },
      }),
    ).rejects.toThrow();
  });

  it("six cours par semaine, toute une année : préparés d'un geste, sans une écriture de plus", async () => {
    const id = await recurring({
      startsOn: FIRST,
      endsOn: addDays(FIRST, 52 * 7 - 1),
      slots: [slot("17:30", [1, 2, 3, 4, 5]), slot("09:30", [3])],
    });
    const counter = ctx.app.get(SchemaOpsCounter);
    const before = counter.total();
    await prepare(id, 1).expect(204);
    expect(counter.total() - before).toBeLessThan(MAX_PREPARE_OPERATIONS);
    expect((await calendar(id)).days.filter(({ date }) => date !== null)).toHaveLength(312);
  });
});
