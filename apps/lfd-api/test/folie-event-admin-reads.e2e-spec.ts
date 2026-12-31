/**
 * E2E des **lectures du back-office** de Folie Event (`plan-e2.md`, lot E2.5,
 * § 8.2) : les places données et restantes d'un événement, et ses inscrits —
 * inscriptions et offerts, recherche, page bornée —, chacune derrière son
 * droit et le mur entre sociétés.
 */
import type request from "supertest";

import type { FolieEventSeatsView } from "../src/folie-event/programme/event/application/event-seats.views.js";
import type { FolieEventGuestsPageView } from "../src/folie-event/ticketing/guests/application/guest.views.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  ADMIN_SUB,
  cancelTicket,
  hirePaul,
  offerBody,
  offered,
  PAUL_SUB,
  recipient,
} from "./folie-event-guests-scene.js";
import { body, nextEmail, register } from "./folie-event-registration-scene.js";
import { eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import { EVENTS, READY, move, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";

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
  await hirePaul(ctx, [arcs]);
  image = await poster(ctx, 936);
});

async function published(legalEntityId = arcs, quota: number | null = null): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, legalEntityId, image, { capacity: 10, quota });
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

function seats(eventId: string, sub = ADMIN_SUB): request.Test {
  return ctx.asSub(sub).get(`${EVENTS}/${eventId}/seats`);
}

function guests(eventId: string, query = "", sub = ADMIN_SUB): request.Test {
  return ctx.asSub(sub).get(`${EVENTS}/${eventId}/guests${query}`);
}

async function guestsOf(eventId: string, query = ""): Promise<FolieEventGuestsPageView> {
  return jsonBody<FolieEventGuestsPageView>(await guests(eventId, query).expect(200));
}

async function registered(event: ReadyEvent, name: string, email: string, count = 1) {
  const lines = [{ ticketTypeId: event.ticketTypeId, count }];
  await register(ctx, event.slug, body(event, { name, email, lines })).expect(202);
}

describe("Folie Events — les places d'un événement", () => {
  it("compte les inscriptions et les offerts, et rend la place d'un billet annulé", async () => {
    const event = await published(arcs, 8);
    await registered(event, "Ana Lopez", nextEmail("ana"), 3);
    const [gift = ""] = await offered(ctx, event.id, offerBody(event, [recipient(nextEmail())]));
    await offered(ctx, event.id, offerBody(event, [recipient(nextEmail())]));
    await cancelTicket(ctx, gift).expect(204);

    const view = jsonBody<FolieEventSeatsView>(await seats(event.id).expect(200));
    expect(view.sessions).toEqual([
      expect.objectContaining({ id: event.sessionId, capacity: 10, taken: 4, remaining: 6 }),
    ]);
    expect(view.ticketTypes).toEqual([
      expect.objectContaining({ id: event.ticketTypeId, quota: 8, taken: 4, remaining: 4 }),
    ]);
  });

  it("un brouillon sans billet : tout reste ; un événement inconnu : 404", async () => {
    const event = await readyEvent(ctx, arcs, image, { capacity: 10 });
    const view = jsonBody<FolieEventSeatsView>(await seats(event.id).expect(200));
    expect(view.sessions).toEqual([expect.objectContaining({ taken: 0, remaining: 10 })]);
    expect(view.ticketTypes).toEqual([expect.objectContaining({ quota: null, remaining: null })]);
    await seats("evenement-inconnu").expect(404);
  });
});

describe("Folie Events — les inscrits d'un événement", () => {
  it("rend les inscriptions et les offerts, avec leurs billets, le plus récent d'abord", async () => {
    const event = await published();
    const ana = nextEmail("ana");
    await registered(event, "Ana Lopez", ana, 2);
    const press = nextEmail("presse");
    const [gift = ""] = await offered(
      ctx,
      event.id,
      offerBody(event, [recipient(press, { name: "Léa Martin" })]),
    );
    await cancelTicket(ctx, gift).expect(204);

    const page = await guestsOf(event.id);
    expect(page).toMatchObject({ total: 2, offset: 0, limit: 50 });
    expect(page.items.map(({ kind, name, email }) => ({ kind, name, email }))).toEqual([
      { kind: "offer", name: "Léa Martin", email: press },
      { kind: "registration", name: "Ana Lopez", email: ana },
    ]);
    const [offer, registration] = page.items;
    expect(offer?.tickets).toEqual([
      expect.objectContaining({ id: gift, sessionId: event.sessionId, state: "cancelled" }),
    ]);
    expect(offer?.tickets[0]?.cancelledAt).not.toBeNull();
    expect(registration?.tickets).toHaveLength(2);
    for (const ticket of registration?.tickets ?? []) {
      expect(ticket).toMatchObject({
        ticketTypeId: event.ticketTypeId,
        state: "valid",
        cancelledAt: null,
      });
    }
  });

  it("cherche dans le nom ou l'e-mail, sans égard à la casse, et pagine", async () => {
    const event = await published();
    await registered(event, "Ana Lopez", nextEmail("ana"));
    await registered(event, "Bruno Petit", nextEmail("bruno"));
    await offered(ctx, event.id, offerBody(event, [recipient(nextEmail("zoe"), { name: "Zoé" })]));

    expect((await guestsOf(event.id, "?q=LOPEZ")).items.map(({ name }) => name)).toEqual([
      "Ana Lopez",
    ]);
    expect((await guestsOf(event.id, "?q=bruno.")).items.map(({ name }) => name)).toEqual([
      "Bruno Petit",
    ]);
    expect(await guestsOf(event.id, "?q=%25")).toMatchObject({ total: 0, items: [] });

    const first = await guestsOf(event.id, "?limit=2");
    const second = await guestsOf(event.id, "?limit=2&offset=2");
    expect(first).toMatchObject({ total: 3, limit: 2 });
    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(1);
    expect(await guestsOf(event.id, "?offset=10")).toMatchObject({ total: 3, items: [] });
  });

  it("tolère accents, ordre des mots et fautes, sans mêler les approchés aux exacts", async () => {
    const event = await published();
    await registered(event, "Zoé Lefèvre", nextEmail("a"));
    await registered(event, "Ana Martin", nextEmail("b"));
    await registered(event, "Bruno Martini", nextEmail("c"));
    const namesFor = async (query: string): Promise<string[]> =>
      (await guestsOf(event.id, `?q=${encodeURIComponent(query)}`)).items.map(({ name }) => name);

    expect(await namesFor("lefevre zoe")).toEqual(["Zoé Lefèvre"]);
    expect(await namesFor("lefevrre")).toEqual(["Zoé Lefèvre"]);
    // « martini » répond exactement : « Martin », à une lettre près, ne sort pas.
    expect(await namesFor("martini")).toEqual(["Bruno Martini"]);
    expect(await namesFor("dupuis")).toEqual([]);
    expect(await guestsOf(event.id, "?q=matrin&limit=1&offset=5")).toMatchObject({
      total: 2,
      items: [],
    });
  });

  it("une faute de frappe ne franchit pas le mur entre sociétés ni l'événement", async () => {
    const event = await published();
    const other = await published(isere);
    await registered(other, "Zoé Lefèvre", nextEmail("a"));

    expect(await guestsOf(event.id, "?q=lefevrre")).toMatchObject({ total: 0, items: [] });
  });

  it("un filtre inconnu ou une page trop grande : 400 ; un événement inconnu : 404", async () => {
    const event = await published();
    await guests(event.id, "?search=ana").expect(400);
    await guests(event.id, "?limit=1000").expect(400);
    await guests("evenement-inconnu").expect(404);
  });
});

describe("Folie Events — les lectures de l'équipe : droits et mur entre sociétés", () => {
  it("les places demandent le programme, les inscrits le droit des inscrits : 403 sinon", async () => {
    const event = await published();
    await seats(event.id, PAUL_SUB).expect(403);
    await guests(event.id, "", MARIE_SUB).expect(403);
    await seats(event.id, MARIE_SUB).expect(200);
    await guests(event.id, "", PAUL_SUB).expect(200);
  });

  it("une société que la personne ne gère pas : 404 sur chaque lecture", async () => {
    const theirs = await published(isere);
    await registered(theirs, "Ana Lopez", nextEmail("ana"));
    await seats(theirs.id, MARIE_SUB).expect(404);
    await guests(theirs.id, "", PAUL_SUB).expect(404);
  });
});
