/**
 * E2E des **routes publiques de lecture** de Folie Event (`plan-e2.md`, lot
 * E2.1, § 8.1) : la liste, la page par son adresse ou une ancienne, et les
 * places qui restent. Sans compte ; un brouillon, un archivé, une page pas
 * encore ouverte ou une adresse inconnue répondent 404 sans dire lequel ; aucune
 * réponse ne porte de numéro `EV-…`, d'identifiant de société ni de version.
 */
import { addDays } from "@lfd/contracts";

import type {
  FolieEventLiveSaleView,
  FolieEventPublicEventSummaryView,
  FolieEventPublicEventView,
  FolieEventTeaserSaleView,
} from "@lfd/folie-event-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { eventScene, poster } from "./folie-event-scene.js";
import {
  PARTY_DAY,
  PUBLIC,
  READY,
  move,
  put,
  read,
  readyEvent,
  takeSeats,
} from "./folie-event-seats-scene.js";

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
  image = await poster(ctx, 933);
});

const visitor = () => ctx.http();

/** Ce que le site garde pour refuser une adresse inconnue sans lire la base. */
const addresses = async () =>
  jsonBody<readonly string[]>(
    await visitor().get("/folie-event/public/event-addresses").expect(200),
  );

/** Ni numéro, ni société, ni version, ni identifiant d'événement : rien que l'équipe range. */
function assertNothingInternal(body: string, eventIds: readonly string[]): void {
  expect(body).not.toMatch(/EV-\d/);
  expect(body).not.toContain(arcs);
  expect(body).not.toContain(isere);
  expect(body).not.toMatch(/"version"|"legalEntityId"|"number"|@/);
  for (const id of eventIds) {
    expect(body).not.toContain(id);
  }
}

async function published(title: string, legalEntityId = arcs, options = {}) {
  const event = await readyEvent(ctx, legalEntityId, image, { title, ...options });
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

describe("Folie Events — les soirées pour le public", () => {
  it("la liste ne montre que les publiées à page ouverte, de toutes les sociétés", async () => {
    const shown = await published("Années 80");
    const other = await published("Disco", isere);
    const draft = await readyEvent(ctx, arcs, image, { title: "Brouillon" });
    const later = await published("Plus tard", arcs, {
      opensAt: { day: addDays(PARTY_DAY, -10), time: "12:00" },
    });
    const response = await visitor().get(PUBLIC).expect(200);
    const list = jsonBody<readonly FolieEventPublicEventSummaryView[]>(response);
    expect(list.map(({ slug }) => slug).sort()).toEqual([shown.slug, other.slug].sort());
    expect(list[0]).toMatchObject({ venue: { name: "La Terrasse", city: "Bourg" } });
    assertNothingInternal(response.text, [shown.id, other.id, draft.id, later.id]);

    // Les prix de l'accueil : les mêmes soirées, à part, jamais gardés.
    const sold = await visitor().get("/folie-event/public/event-sales").expect(200);
    expect(sold.headers["cache-control"]).toBe("no-store");
    const sales = jsonBody<readonly FolieEventTeaserSaleView[]>(sold);
    expect(sales.map(({ slug }) => slug)).toEqual(list.map(({ slug }) => slug));
    expect(sales[0]).toMatchObject({ state: "open" });
    assertNothingInternal(sold.text, [shown.id, other.id, draft.id, later.id]);
  });

  it("la page dit séances et tarifs ; une ancienne adresse rend la courante", async () => {
    const event = await published("Années 80");
    const page = await visitor().get(`${PUBLIC}/${event.slug}`).expect(200);
    const view = jsonBody<FolieEventPublicEventView>(page);
    expect(view).toMatchObject({
      slug: event.slug,
      status: "published",
      sessions: [{ id: event.sessionId }],
      ticketTypes: [{ id: event.ticketTypeId, maxPerOrder: 6 }],
    });
    assertNothingInternal(page.text, [event.id]);
    expect(page.text).not.toMatch(/price|remaining/iu);

    const { version, venue, theme, ...rest } = await read(ctx, event.id);
    const details = {
      title: rest.title,
      text: rest.text,
      posterUrl: rest.posterUrl,
      opensAt: rest.opensAt,
      venueId: venue?.id ?? null,
      themeId: theme?.id ?? null,
    };
    await put(ctx, event.id, "details", {
      version,
      ...details,
      slug: "nouvelle-adresse",
      minimumAge: 18,
      entryConditions: { fr: "Tenue correcte" },
    }).expect(204);
    const moved = await visitor().get(`${PUBLIC}/${event.slug}`).expect(200);
    expect(jsonBody<FolieEventPublicEventView>(moved).slug).toBe("nouvelle-adresse");
    // Annoncés au public, et gardés par une saisie qui ne les dit pas.
    const rules = { minimumAge: 18, entryConditions: { fr: "Tenue correcte" } };
    expect(jsonBody<FolieEventPublicEventView>(moved)).toMatchObject(rules);
    await put(ctx, event.id, "details", {
      version: version + 1,
      ...details,
      title: { fr: "Autre titre" },
      slug: "nouvelle-adresse",
    }).expect(204);
    expect(await read(ctx, event.id)).toMatchObject(rules);
    await put(ctx, event.id, "details", {
      version: version + 2,
      ...details,
      slug: "nouvelle-adresse",
      minimumAge: 0,
    }).expect(400);
    expect(await addresses()).toEqual([event.slug, "nouvelle-adresse"].sort());
  });

  it("brouillon, archivé, page pas encore ouverte, inconnue : le même 404", async () => {
    const draft = await readyEvent(ctx, arcs, image, { title: "Brouillon" });
    const archived = await readyEvent(ctx, arcs, image, { title: "Archivé" });
    await move(ctx, archived.id, "archive", READY).expect(204);
    const later = await published("Plus tard", arcs, {
      opensAt: { day: addDays(PARTY_DAY, -10), time: "12:00" },
    });
    const bodies = new Set<string>();
    for (const slug of [draft.slug, archived.slug, later.slug, "inconnue"]) {
      const page = await visitor().get(`${PUBLIC}/${slug}`).expect(404);
      await visitor().get(`${PUBLIC}/${slug}/availability`).expect(404);
      bodies.add(JSON.stringify((page.body as { message?: unknown }).message));
    }
    expect(bodies.size).toBe(1);
    // La liste des adresses ne trahit pas ce que les pages taisent.
    expect(await addresses()).toEqual([]);
  });

  it("suspendue ou annulée, la page reste et le dit", async () => {
    const paused = await published("Suspendue");
    await move(ctx, paused.id, "pause", READY + 1).expect(204);
    const cancelled = await published("Annulée");
    await move(ctx, cancelled.id, "cancel", READY + 1, { reason: "Tempête" }).expect(204);
    const read = async (slug: string) =>
      jsonBody<FolieEventPublicEventView>(await visitor().get(`${PUBLIC}/${slug}`).expect(200));
    expect((await read(paused.slug)).status).toBe("paused");
    expect((await read(cancelled.slug)).status).toBe("cancelled");
    const list = jsonBody<readonly FolieEventPublicEventSummaryView[]>(
      await visitor().get(PUBLIC).expect(200),
    );
    expect(list).toEqual([]);
  });

  it("les places qui restent : no-store, et à jour de chaque prise", async () => {
    const event = await published("Années 80", arcs, { capacity: 50, quota: 30 });
    await takeSeats(ctx, event.sessionId, 4);
    const first = await visitor().get(`${PUBLIC}/${event.slug}/availability`).expect(200);
    expect(first.headers["cache-control"]).toBe("no-store");
    expect(jsonBody<FolieEventLiveSaleView>(first)).toEqual({
      status: "published",
      resales: [],
      sessions: [{ id: event.sessionId, remaining: 46, open: true }],
      ticketTypes: [
        {
          id: event.ticketTypeId,
          priceCents: 0,
          leftAtPrice: null,
          nextPriceCents: null,
          remaining: 26,
          onSale: true,
        },
      ],
    });
    assertNothingInternal(first.text, [event.id]);
    await takeSeats(ctx, event.sessionId, 1);
    const again = await visitor().get(`${PUBLIC}/${event.slug}/availability`).expect(200);
    expect(jsonBody<FolieEventLiveSaleView>(again).sessions).toEqual([
      { id: event.sessionId, remaining: 45, open: true },
    ]);
  });
});
