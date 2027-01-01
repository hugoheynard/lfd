/**
 * E2E des **événements** de Folie Event (`plan-e1.md`, lot E1.3) : le brouillon,
 * ses séances, ses tarifs, son numéro, son adresse et sa copie.
 *
 * Le vrai Postgres prouve ce que le code seul ne tient pas : la suite des
 * numéros sous des créations simultanées, l'adresse jamais reprise, les
 * refus de la base, et le mur sur chaque route.
 */
import type { FolieEventEventSummaryView, FolieEventEventView } from "@lfd/backoffice-contracts";
import { addDays, instantToLocal } from "@lfd/contracts";

import { EventNotices } from "../src/folie-event/programme/channels/index.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { EVENT_ROOT, eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const EVENTS = `${EVENT_ROOT}/events`;
const PARALLEL_DRAFTS = 6;
const TODAY = instantToLocal(new Date()).day;
const PARTY_DAY = addDays(TODAY, 30);
const YEAR = TODAY.slice(0, 4);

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

function post(path: string, body: object, as = admin) {
  return as().post(path).set(INTENT_KEY, freshIntent()).send(body);
}
async function created(path: string, body: object): Promise<string> {
  return jsonBody<{ id: string }>(await post(path, body).expect(201)).id;
}
const draft = (legalEntityId: string, over: object = {}) =>
  created(EVENTS, {
    legalEntityId,
    title: { fr: "Années 80" },
    venueId: null,
    themeId: null,
    ...over,
  });
const venue = (legalEntityId: string, maxAttendance = 800) =>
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
    maxAttendance,
  });
const theme = (legalEntityId: string, posterUrl: string | null = null) =>
  created(`${EVENT_ROOT}/themes`, {
    legalEntityId,
    name: "Disco",
    posterUrl,
    text: { fr: "Venez en disco" },
  });

async function read(id: string): Promise<FolieEventEventView> {
  return jsonBody<FolieEventEventView>(await admin().get(`${EVENTS}/${id}`).expect(200));
}
async function list(query = ""): Promise<readonly FolieEventEventSummaryView[]> {
  return jsonBody<readonly FolieEventEventSummaryView[]>(
    await admin().get(`${EVENTS}${query}`).expect(200),
  );
}
/** La fiche telle que l'écran la renvoie. */
async function details(id: string, over: object = {}) {
  const { title, text, posterUrl, slug, opensAt, version, ...event } = await read(id);
  const choices = { venueId: event.venue?.id ?? null, themeId: event.theme?.id ?? null };
  return { title, text, posterUrl, slug, opensAt, version, ...choices, ...over };
}
const SESSION = {
  day: PARTY_DAY,
  startTime: "22:00",
  durationMinutes: 300,
  doorsMinutesBefore: 30,
  capacity: 900,
};
const TICKET = {
  name: { fr: "Plein tarif", en: "Full price" },
  priceCents: 2500,
  quota: 300,
  maxPerOrder: 6,
  salesOpenAt: null,
  salesCloseAt: { day: PARTY_DAY, time: "18:00" },
};
async function withLines(id: string): Promise<void> {
  await admin()
    .put(`${EVENTS}/${id}/sessions`)
    .send({ version: 1, sessions: [SESSION] })
    .expect(204);
  await admin()
    .put(`${EVENTS}/${id}/ticket-types`)
    .send({ version: 2, ticketTypes: [TICKET] })
    .expect(204);
}

describe("Folie Events — l'événement en brouillon", () => {
  it("naît avec un numéro, une adresse, et une COPIE de l'affiche et du texte de son thème", async () => {
    const image = await poster(ctx, 911);
    const themeId = await theme(arcs, image);
    const id = await draft(arcs, { venueId: await venue(arcs), themeId });

    expect(await read(id)).toMatchObject({
      number: `EV-${YEAR}-0001`,
      slug: "annees-80",
      posterUrl: image,
      text: { fr: "Venez en disco" },
      status: "draft",
      venue: { name: "La Terrasse", archived: false },
      theme: { name: "Disco" },
    });
    await admin()
      .put(`${EVENT_ROOT}/themes/${themeId}`)
      .send({ name: "Disco", posterUrl: null, text: null, version: 1 })
      .expect(204);
    expect(await read(id)).toMatchObject({ posterUrl: image, text: { fr: "Venez en disco" } });
  });

  it("suit en direct la couleur de son thème, sauf s'il a la sienne", async () => {
    const themeId = await theme(arcs);
    const recolor = (version: number, posterColor: string) =>
      admin()
        .put(`${EVENT_ROOT}/themes/${themeId}`)
        .send({ name: "Disco", posterUrl: null, text: null, version, posterColor });
    await recolor(1, "#FF5A2B").expect(204);
    const id = await draft(arcs, { venueId: await venue(arcs), themeId });
    const notices = ctx.app.get(EventNotices, { strict: false });
    const shown = async () => (await notices.of(id))?.posterColor;
    expect((await read(id)).posterColor).toBeNull();
    expect(await shown()).toBe("#ff5a2b");

    await recolor(2, "#ffc72e").expect(204);
    expect(await shown()).toBe("#ffc72e");

    await admin()
      .put(`${EVENTS}/${id}/details`)
      .send(await details(id, { posterColor: "#2350ff" }))
      .expect(204);
    expect(await shown()).toBe("#2350ff");
    // Un envoi qui n'en parle pas (un écran d'avant) ne l'efface pas.
    await admin()
      .put(`${EVENTS}/${id}/details`)
      .send(await details(id, { title: { fr: "Autre titre" } }))
      .expect(204);
    expect((await read(id)).posterColor).toBe("#2350ff");
    await recolor(3, "rouge").expect(400);
  });

  it("des créations simultanées ont des numéros qui se suivent, toutes sociétés confondues", async () => {
    await Promise.all(
      Array.from({ length: PARALLEL_DRAFTS }, (_, i) =>
        draft(i % 2 === 0 ? arcs : isere, { title: { fr: `Soirée ${String(i)}` } }),
      ),
    );
    const numbers = (await list()).map(({ number }) => number).sort();
    expect(numbers).toEqual(
      Array.from({ length: PARALLEL_DRAFTS }, (_, i) => `EV-${YEAR}-000${String(i + 1)}`),
    );
    expect(await list(`?number=ev-${YEAR}-0003`)).toHaveLength(1);
  });

  it("enregistre séances et tarifs, garde leurs identifiants, archive sans supprimer", async () => {
    const id = await draft(arcs, { venueId: await venue(arcs, 800) });
    await withLines(id);
    const before = await read(id);
    expect(before.sessions[0]).toMatchObject({ ...SESSION, exceedsVenue: true });
    expect(before.ticketTypes[0]).toMatchObject(TICKET);

    const kept = { ...SESSION, id: before.sessions[0]?.id, capacity: 700 };
    const other = { ...SESSION, day: addDays(PARTY_DAY, 1) };
    const path = `${EVENTS}/${id}/sessions`;
    await admin()
      .put(path)
      .send({ version: 3, sessions: [other, kept] })
      .expect(204);
    await admin()
      .put(path)
      .send({ version: 3, sessions: [kept, other] })
      .expect(204);
    const both = await read(id);
    expect(both.sessions.map((session) => session.capacity)).toEqual([700, 900]);
    expect(both.sessions[0]?.id).toBe(kept.id);

    await admin()
      .put(path)
      .send({ version: 4, sessions: [{ ...other, id: both.sessions[1]?.id }] })
      .expect(204);
    const rows = await ctx.prisma.folieEventSession.findMany({ where: { eventId: id } });
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.id === kept.id)?.archivedAt).not.toBeNull();
    await admin()
      .put(path)
      .send({ version: 5, sessions: [kept] })
      .expect(409);
    await admin()
      .put(path)
      .send({ version: 5, sessions: [{ ...SESSION, capacity: 299 }] })
      .expect(409);
  });

  it("une adresse donnée reste à son événement, qui peut la reprendre", async () => {
    const first = await draft(arcs);
    const second = await draft(isere);
    expect((await read(second)).slug).toBe(`annees-80-ev-${YEAR}-0002`);

    const move = async (id: string, slug: string, status: number) => {
      await admin()
        .put(`${EVENTS}/${id}/details`)
        .send(await details(id, { slug }))
        .expect(status);
    };
    await move(first, "disco", 204);
    await move(second, "annees-80", 409);
    await move(second, "disco", 409);
    await move(second, "Disco !", 400);
    await move(first, "annees-80", 204);
    expect((await read(first)).slug).toBe("annees-80");
  });

  it("corrige la fiche, la journalise en clair, et refuse le lieu d'une autre société", async () => {
    const id = await draft(arcs);
    const venueId = await venue(arcs);
    const body = await details(id, { venueId, opensAt: { day: TODAY, time: "10:00" } });
    await admin().put(`${EVENTS}/${id}/details`).send(body).expect(204);
    await admin().put(`${EVENTS}/${id}/details`).send(body).expect(204);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_event_event.details_changed" },
    });
    expect(facts).toHaveLength(1);
    expect(facts[0]?.payload).toMatchObject({
      number: `EV-${YEAR}-0001`,
      legalEntityId: arcs,
      changes: { venue: { from: null, to: "La Terrasse" } },
    });
    const foreign = await details(id, { venueId: await venue(isere) });
    await admin().put(`${EVENTS}/${id}/details`).send(foreign).expect(409);
  });

  it("la base refuse de supprimer un événement, de changer son numéro ou sa société, et un lieu étranger", async () => {
    const id = await draft(arcs);
    const where = { id };
    const { folieEventEvent: events } = ctx.prisma;
    await expect(events.delete({ where })).rejects.toThrow();
    await expect(events.update({ where, data: { number: `EV-${YEAR}-9999` } })).rejects.toThrow();
    await expect(events.update({ where, data: { legalEntityId: isere } })).rejects.toThrow();
    await expect(events.update({ where, data: { venueId: await venue(isere) } })).rejects.toThrow();
  });

  it("se copie à un autre jour ; vers une autre société, sans lieu ni thème", async () => {
    const id = await draft(arcs, { venueId: await venue(arcs), themeId: await theme(arcs) });
    await withLines(id);
    const day = addDays(PARTY_DAY, 7);
    const path = `${EVENTS}/${id}/duplicate`;

    const copy = await read(await created(path, { legalEntityId: arcs, day, venueId: null }));
    expect(copy).toMatchObject({
      number: `EV-${YEAR}-0002`,
      slug: `annees-80-${day}`,
      venue: { name: "La Terrasse" },
      theme: { name: "Disco" },
      sessions: [{ ...SESSION, day }],
      ticketTypes: [{ ...TICKET, salesCloseAt: { day, time: "18:00" } }],
    });
    const abroad = await read(await created(path, { legalEntityId: isere, day, venueId: null }));
    expect(abroad).toMatchObject({ legalEntityId: isere, venue: null, theme: null });
    await post(path, { legalEntityId: arcs, day: null, venueId: null }).expect(400);
  });

  it("liste par jours de Paris, bornes comprises", async () => {
    const id = await draft(arcs);
    await withLines(id);
    expect(await list(`?from=${PARTY_DAY}&to=${PARTY_DAY}`)).toHaveLength(1);
    expect(await list(`?from=${addDays(PARTY_DAY, 1)}`)).toEqual([]);
    expect(await list("?status=archived")).toEqual([]);
  });

  it("le mur tient sur chaque route", async () => {
    const id = await draft(isere);
    const path = `${EVENTS}/${id}`;
    expect(jsonBody(await marie().get(EVENTS).expect(200))).toEqual([]);
    expect(jsonBody(await marie().get(`${EVENTS}?number=EV-${YEAR}-0001`).expect(200))).toEqual([]);
    await marie().get(path).expect(404);
    await marie()
      .put(`${path}/details`)
      .send(await details(id))
      .expect(404);
    await marie().put(`${path}/sessions`).send({ version: 1, sessions: [] }).expect(404);
    await marie().put(`${path}/ticket-types`).send({ version: 1, ticketTypes: [] }).expect(404);
    await post(
      `${path}/duplicate`,
      { legalEntityId: arcs, day: null, venueId: null },
      marie,
    ).expect(404);
    const body = { legalEntityId: isere, title: { fr: "Pris" }, venueId: null, themeId: null };
    await post(EVENTS, body, marie).expect(404);
    await post(EVENTS, { ...body, legalEntityId: arcs, venueId: await venue(isere) }, marie).expect(
      404,
    );
  });

  it("son affiche compte à la médiathèque, masquée à qui ne gère pas la société, et suit un remplacement", async () => {
    const [image, next] = [await poster(ctx, 921), await poster(ctx, 922)];
    const id = await draft(isere);
    await admin()
      .put(`${EVENTS}/${id}/details`)
      .send(await details(id, { posterUrl: image }))
      .expect(204);
    const seen = async (as: typeof admin) =>
      jsonBody<unknown>(await as().get("/media/carriers").query({ url: image }).expect(200));

    expect(await seen(admin)).toEqual([
      { kind: "folie_event_event", id, label: `EV-${YEAR}-0001 · Années 80` },
    ]);
    expect(await seen(marie)).toEqual([expect.objectContaining({ kind: "restricted" })]);
    await marie()
      .delete(`/media?url=${encodeURIComponent(image)}`)
      .expect(409);
    await post("/media/replace", { from: image, to: next }, marie).expect(409);
    await post("/media/replace", { from: image, to: next }).expect(204);
    expect((await read(id)).posterUrl).toBe(next);
  });

  it("un logo de partenaire compte et se remplace comme l'affiche ; la copie le reprend", async () => {
    const [logo, next] = [await poster(ctx, 923), await poster(ctx, 924)];
    const id = await draft(isere);
    const path = `${EVENTS}/${id}/partner-logos`;
    const partnerLogos = [
      { name: "Evian", logoUrl: null, website: "https://evian.fr/" },
      { name: "Ricard", logoUrl: logo, website: null },
    ];
    await admin().put(path).send({ version: 1, partnerLogos }).expect(204);
    await admin().put(path).send({ version: 1, partnerLogos }).expect(204);
    expect(await read(id)).toMatchObject({ partnerLogos, version: 2 });
    const unknown = [{ name: "X", logoUrl: "https://media.test/inconnu.webp", website: null }];
    await admin().put(path).send({ version: 2, partnerLogos: unknown }).expect(404);
    await admin().put(path).send({ version: 1, partnerLogos: [] }).expect(409);
    await marie().put(path).send({ version: 2, partnerLogos: [] }).expect(404);

    const seen = await admin().get("/media/carriers").query({ url: logo }).expect(200);
    expect(jsonBody<unknown>(seen)).toEqual([
      { kind: "folie_event_event", id, label: `EV-${YEAR}-0001 · Années 80` },
    ]);
    await admin()
      .delete(`/media?url=${encodeURIComponent(logo)}`)
      .expect(409);
    const copy = await created(`${EVENTS}/${id}/duplicate`, {
      legalEntityId: isere,
      day: null,
      venueId: null,
    });
    await post("/media/replace", { from: logo, to: next }, marie).expect(409);
    await post("/media/replace", { from: logo, to: next }).expect(204);
    const followed = [partnerLogos[0], { ...partnerLogos[1], logoUrl: next }];
    expect((await read(id)).partnerLogos).toEqual(followed);
    expect((await read(copy)).partnerLogos).toEqual(followed);

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_event_event.partner_logos_changed" },
    });
    expect(facts.map(({ payload }) => payload)).toEqual([
      expect.objectContaining({ from: [], to: ["Evian (https://evian.fr/), sans logo", "Ricard"] }),
    ]);
  });
});
