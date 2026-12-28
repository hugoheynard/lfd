/**
 * **La liste des événements, page par page**, sur le vrai Postgres : l'ordre, la suite sans
 * trou ni doublon, la recherche sans accents, les finis à part, et le mur des sociétés.
 */
import type { FolieEventEventPageView } from "@lfd/backoffice-contracts";

import { EVENTS_PER_PAGE } from "../src/folie-event/programme/event/application/search-events.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { MARIE_SUB, eventScene, poster } from "./folie-event-scene.js";
import { EVENTS, READY, move, readyEvent, takeSeats } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: Clock, value: clock }],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  image = await poster(ctx, 951);
});

async function page(query: object = {}, sub = "staff-e2e"): Promise<FolieEventEventPageView> {
  const sent = ctx.asSub(sub).get(`${EVENTS}/search`).query(query);
  return jsonBody<FolieEventEventPageView>(await sent.expect(200));
}
const idsOf = ({ items }: FolieEventEventPageView) => items.map(({ id }) => id);

async function undated(): Promise<void> {
  await ctx
    .asSub("staff-e2e")
    .post(EVENTS)
    .set(INTENT_KEY, freshIntent())
    .send({ legalEntityId: arcs, title: { fr: "Sans date" }, venueId: null, themeId: null })
    .expect(201);
}

describe("Folie Event — la liste page par page", () => {
  it("dit les places prises, et passe l'événement fini dans « Terminés »", async () => {
    const event = await readyEvent(ctx, arcs, image, { capacity: 20 });
    await move(ctx, event.id, "publish", READY).expect(204);
    await takeSeats(ctx, event.sessionId, 3);
    expect((await page()).items).toMatchObject([
      { id: event.id, status: "published", sessions: [{ capacity: 20, taken: 3 }], soldOut: false },
    ]);
    expect(idsOf(await page({ view: "past" }))).toEqual([]);

    const { endsAt } = await ctx.prisma.folieEventSession.findUniqueOrThrow({
      where: { id: event.sessionId },
    });
    clock.set(endsAt);
    expect(idsOf(await page())).toEqual([]);
    expect(idsOf(await page({ view: "published" }))).toEqual([]);
    expect(idsOf(await page({ view: "past" }))).toEqual([event.id]);
  });

  it("rend tout, une page après l'autre, sans trou ni doublon ; sans séance d'abord", async () => {
    const dated = await readyEvent(ctx, arcs, image);
    const total = EVENTS_PER_PAGE + 2;
    for (let index = 0; index < total; index += 1) {
      await undated();
    }
    const first = await page();
    expect(first.items).toHaveLength(EVENTS_PER_PAGE);
    const second = await page({ after: first.nextCursor });
    expect(second.nextCursor).toBeNull();
    const all = [...idsOf(first), ...idsOf(second)];
    expect(new Set(all).size).toBe(total + 1);
    expect(all.at(-1)).toBe(dated.id);
  });

  it("cherche chaque mot, sans accents ni majuscules, dans le nom, le numéro et le lieu", async () => {
    const eighties = await readyEvent(ctx, arcs, image, { title: "Années 80" });
    const disco = await readyEvent(ctx, arcs, image, { title: "Disco" });
    expect(idsOf(await page({ text: "ANNEES terrasse" }))).toEqual([eighties.id]);
    expect(idsOf(await page({ text: "terrasse" }))).toHaveLength(2);
    const { number } = (await page({ text: "disco" })).items[0] ?? { number: "" };
    expect(idsOf(await page({ text: number }))).toEqual([disco.id]);
    expect(idsOf(await page({ text: "%" }))).toEqual([]);
  });

  it("ne montre que les sociétés de la personne, même nommée dans le filtre", async () => {
    const mine = await readyEvent(ctx, arcs, image);
    await readyEvent(ctx, isere, image);
    expect(idsOf(await page())).toHaveLength(2);
    // Marie ne gère que les Arcs.
    expect(idsOf(await page({}, MARIE_SUB))).toEqual([mine.id]);
    expect(idsOf(await page({ legalEntityId: isere }, MARIE_SUB))).toEqual([]);
  });

  it("un curseur ou un onglet inconnu se refuse", async () => {
    await ctx.asSub("staff-e2e").get(`${EVENTS}/search`).query({ after: "zut" }).expect(400);
    await ctx.asSub("staff-e2e").get(`${EVENTS}/search`).query({ view: "tout" }).expect(400);
  });
});
