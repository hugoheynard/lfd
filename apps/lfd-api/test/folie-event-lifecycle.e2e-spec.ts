/**
 * E2E des **états** d'un événement de Folie Event (`plan-e1.md`, lot E1.4) :
 * publier, suspendre, annuler, archiver, et la publication groupée.
 *
 * Le vrai Postgres prouve le tout ou rien, les gestes simultanés, les refus de
 * la base, et le mur sur chaque route.
 */
import type { FolieEventEventSummaryView, FolieEventEventView } from "@lfd/backoffice-contracts";
import { addDays, instantToLocal } from "@lfd/contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { ENTITIES, EVENT_ROOT, eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const EVENTS = `${EVENT_ROOT}/events`;
const PARTY_DAY = addDays(instantToLocal(new Date()).day, 30);
/** La version d'un événement prêt : né, puis fiche, séances et tarifs. */
const READY = 4;
const BATCH = 12;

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
  image = await poster(ctx, 931);
});

const admin = () => ctx.asSub("staff-e2e");
const marie = () => ctx.asSub(MARIE_SUB);

async function created(path: string, body: object): Promise<string> {
  const sent = admin().post(path).set(INTENT_KEY, freshIntent()).send(body);
  return jsonBody<{ id: string }>(await sent.expect(201)).id;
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
const FREE = {
  name: { fr: "Entrée libre" },
  priceCents: 0,
  quota: null,
  maxPerOrder: 6,
  salesOpenAt: null,
  salesCloseAt: null,
};
async function ready(legalEntityId: string, venueId: string, title = "Années 80"): Promise<string> {
  const body = { legalEntityId, title: { fr: title }, venueId, themeId: null };
  const id = await created(EVENTS, body);
  const { slug } = await read(id);
  const details = { title: { fr: title }, text: null, slug, opensAt: null, venueId, themeId: null };
  const session = {
    day: PARTY_DAY,
    startTime: "22:00",
    durationMinutes: 300,
    doorsMinutesBefore: 30,
    capacity: 500,
  };
  await put(id, "details", { version: 1, posterUrl: image, ...details }).expect(204);
  await put(id, "sessions", { version: 2, sessions: [session] }).expect(204);
  await put(id, "ticket-types", { version: 3, ticketTypes: [FREE] }).expect(204);
  return id;
}
async function read(id: string): Promise<FolieEventEventView> {
  return jsonBody<FolieEventEventView>(await admin().get(`${EVENTS}/${id}`).expect(200));
}
const put = (id: string, part: string, body: object) =>
  admin().put(`${EVENTS}/${id}/${part}`).send(body);
const move = (id: string, gesture: string, version: number, over: object = {}, as = admin) =>
  as()
    .post(`${EVENTS}/${id}/${gesture}`)
    .send({ version, ...over });
const publishAll = (events: readonly { id: string; version: number }[], as = admin) =>
  as().post(`${EVENTS}/publish`).send({ events });
const facts = (verb: string) =>
  ctx.prisma.activityEvent.findMany({ where: { type: `folie_event_event.${verb}` } });

describe("Folie Events — les états d'un événement", () => {
  it("se publie, se suspend, reprend, repasse en brouillon, s'archive et se restaure", async () => {
    const id = await ready(arcs, await venue(arcs));
    const steps = [
      ["publish", "published"],
      ["pause", "paused"],
      ["resume", "published"],
      ["withdraw", "draft"],
      ["archive", "archived"],
      ["restore", "draft"],
    ] as const;
    for (const [i, [gesture, status]] of steps.entries()) {
      await move(id, gesture, READY + i).expect(204);
      await move(id, gesture, READY + i).expect(204);
      expect(await read(id)).toMatchObject({ status, version: READY + i + 1 });
    }
    for (const verb of ["published", "paused", "resumed", "withdrawn", "archived", "restored"]) {
      expect(await facts(verb)).toHaveLength(1);
    }
  });

  it("s'annule avec un motif, garde son numéro, et ne revient pas", async () => {
    const id = await ready(arcs, await venue(arcs));
    const { number } = await read(id);
    await move(id, "cancel", READY, { reason: "Tempête" }).expect(409);
    await move(id, "publish", READY).expect(204);
    await move(id, "cancel", READY + 1, { reason: " " }).expect(400);
    await move(id, "cancel", READY + 1, { reason: "Tempête" }).expect(204);
    await move(id, "cancel", READY + 1, { reason: "Tempête" }).expect(204);
    expect(await read(id)).toMatchObject({
      number,
      status: "cancelled",
      cancellationReason: "Tempête",
    });
    const [fact, ...others] = await facts("cancelled");
    expect(others).toEqual([]);
    expect(fact?.payload).toMatchObject({ number, legalEntityId: arcs, reason: "Tempête" });
    await move(id, "withdraw", READY + 2).expect(409);
    await move(id, "publish", READY + 2).expect(409);
  });

  it("refuse un lieu ou une société archivés, et le payant après coup", async () => {
    const venueId = await venue(arcs);
    const id = await ready(arcs, venueId);
    await move(id, "publish", READY).expect(204);
    const paid = { version: READY + 1, ticketTypes: [{ ...FREE, priceCents: 2500 }] };
    await put(id, "ticket-types", paid).expect(409);
    await move(id, "pause", READY + 1).expect(204);
    await admin().post(`${EVENT_ROOT}/venues/${venueId}/archive`).send({ version: 1 }).expect(204);
    const refusal = await move(id, "resume", READY + 2).expect(409);
    expect(refusal.text).toContain("lieu en service");
    await admin().post(`${EVENT_ROOT}/venues/${venueId}/restore`).send({ version: 2 }).expect(204);
    await admin().put(`${ENTITIES}/${arcs}/archived`).send({ archived: true }).expect(204);
    expect((await move(id, "resume", READY + 2).expect(409)).text).toContain("société en service");
  });

  it("publie plusieurs dates d'un coup, une fois chacune", async () => {
    const venueId = await venue(arcs);
    const ids: string[] = [];
    for (let i = 0; i < BATCH; i += 1) {
      ids.push(await ready(arcs, venueId));
    }
    const targets = ids.map((id) => ({ id, version: READY }));
    // Deux envois simultanés, en ordre inverse : ni blocage, ni double écriture.
    const answers = await Promise.all([publishAll(targets), publishAll([...targets].reverse())]);
    expect(answers.map(({ status }) => status)).toEqual([204, 204]);
    const list = await admin().get(`${EVENTS}?status=published`).expect(200);
    const published = jsonBody<readonly FolieEventEventSummaryView[]>(list);
    expect(published).toHaveLength(BATCH);
    expect(published.every(({ version }) => version === READY + 1)).toBe(true);
    expect(await facts("published")).toHaveLength(BATCH);
  });

  it("une seule date incomplète retient tout le lot, et chaque refus est nommé", async () => {
    const venueId = await venue(arcs);
    const good = await ready(arcs, venueId);
    const stale = await ready(arcs, venueId);
    const bare = await created(EVENTS, {
      legalEntityId: arcs,
      title: { fr: "Années 80" },
      venueId: null,
      themeId: null,
    });
    const refusal = await publishAll([
      { id: good, version: READY },
      { id: stale, version: READY - 1 },
      { id: bare, version: 1 },
    ]).expect(409);
    const [staleNumber, bareNumber] = [(await read(stale)).number, (await read(bare)).number];
    expect(refusal.text).toContain(`${staleNumber} (${PARTY_DAY})`);
    expect(refusal.text).toContain(bareNumber);
    expect(refusal.text).not.toContain((await read(good)).number);
    expect(await read(good)).toMatchObject({ status: "draft", version: READY });
    expect(await facts("published")).toEqual([]);
    const twice = { id: good, version: READY };
    await publishAll([twice, twice]).expect(400);
    await publishAll([]).expect(400);
  });

  it("la base refuse une annulation sans motif, et une publication sans lieu ni affiche", async () => {
    const id = await created(EVENTS, {
      legalEntityId: arcs,
      title: { fr: "Vide" },
      venueId: null,
      themeId: null,
    });
    const { folieEventEvent: events } = ctx.prisma;
    const where = { id };
    await expect(events.update({ where, data: { status: "cancelled" } })).rejects.toThrow();
    await expect(events.update({ where, data: { status: "published" } })).rejects.toThrow();
    await expect(events.update({ where, data: { cancellationReason: "Non" } })).rejects.toThrow();
  });

  it("le mur tient sur chaque passage, lot compris", async () => {
    const mine = await ready(arcs, await venue(arcs));
    const other = await ready(isere, await venue(isere));
    for (const gesture of ["publish", "withdraw", "pause", "resume", "archive", "restore"]) {
      await move(other, gesture, READY, {}, marie).expect(404);
    }
    await move(other, "cancel", READY, { reason: "Non" }, marie).expect(404);
    const both = [mine, other].map((id) => ({ id, version: READY }));
    await publishAll(both, marie).expect(404);
    expect(await read(mine)).toMatchObject({ status: "draft" });
    expect(await read(other)).toMatchObject({ status: "draft", version: READY });
  });
});
