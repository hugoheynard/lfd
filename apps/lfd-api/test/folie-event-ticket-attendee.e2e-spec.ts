/**
 * E2E de **l'attribution d'un billet** de Folie Event (`plan-de-table.md`, lot
 * T0) : dire qui vient, à côté de qui a acheté. Le nom arrive aux téléphones de
 * porte déjà chargés ; la limite de places par adresse ne bouge pas ; le droit
 * des inscrits et le mur entre sociétés tiennent la route.
 */
import type { FolieEventGuestsPageView } from "@lfd/backoffice-contracts";

import type { FolieEventDoorOpenedView } from "../src/folie-event/ticketing/door/application/door-access.views.js";
import type {
  FolieEventDoorChangesView,
  FolieEventDoorSessionView,
} from "../src/folie-event/ticketing/door/application/door-session.views.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  ADMIN_SUB,
  cancelTicket,
  hirePaul,
  PAUL_SUB,
  TICKETS_ADMIN,
} from "./folie-event-guests-scene.js";
import {
  body,
  nextEmail,
  nextIp,
  register,
  ticketIdsOf,
  validTickets,
} from "./folie-event-registration-scene.js";
import { EVENT_ROOT, eventScene, poster } from "./folie-event-scene.js";
import { EVENTS, READY, move, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const DOOR = "/folie-event/door";
const MARIE = { name: "Marie Curie", email: "marie@example.fr" };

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
  image = await poster(ctx, 951);
});

async function published(legalEntityId = arcs): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, legalEntityId, image);
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

/** Dupont prend deux billets ; rend leurs identifiants et son adresse. */
async function dupont(event: ReadyEvent) {
  const sent = body(event, {
    name: "Dupont",
    email: nextEmail("dupont"),
    lines: [{ ticketTypeId: event.ticketTypeId, count: 2 }],
  });
  await register(ctx, event.slug, sent).expect(202);
  const [first = "", second = ""] = await ticketIdsOf(ctx, sent.requestId);
  return { first, second, email: sent.email };
}

const attribute = (ticketId: string, attendee: unknown, sub = ADMIN_SUB) =>
  ctx.asSub(sub).put(`${TICKETS_ADMIN}/${ticketId}/attendee`).send({ attendee });

async function guests(eventId: string, q: string): Promise<FolieEventGuestsPageView> {
  return jsonBody<FolieEventGuestsPageView>(
    await ctx.asSub(ADMIN_SUB).get(`${EVENTS}/${eventId}/guests`).query({ q }).expect(200),
  );
}

async function doorToken(sessionId: string): Promise<string> {
  const issued = jsonBody<{ openingCode: string }>(
    await ctx
      .asSub(ADMIN_SUB)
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
  return jsonBody<FolieEventDoorOpenedView>(opened).token;
}

const door = (token: string, path: string) =>
  ctx
    .http()
    .get(`${DOOR}/${path}`)
    .set("x-lfc-client-ip", nextIp())
    .set("x-folie-event-door-token", token);

describe("Folie Events — dire qui vient avec un billet", () => {
  it("un seul billet porte le nom ; la liste le montre, la recherche le trouve", async () => {
    const event = await published();
    const { first, second } = await dupont(event);
    await register(ctx, event.slug, body(event, { name: "Autre" })).expect(202);
    await attribute(first, MARIE).expect(204);
    for (const q of ["curie", "marie@"]) {
      const page = await guests(event.id, q);
      expect(page.total).toBe(1);
      expect(page.items[0]?.name).toBe("Dupont");
      expect(
        Object.fromEntries(page.items[0]?.tickets.map((t) => [t.id, t.attendee]) ?? []),
      ).toEqual({ [first]: MARIE, [second]: null });
    }
    expect((await guests(event.id, "personne")).total).toBe(0);
  });

  it("le compte d'une page au-delà de la dernière voit aussi les noms attribués", async () => {
    const event = await published();
    const { first } = await dupont(event);
    await attribute(first, MARIE).expect(204);
    const page = jsonBody<FolieEventGuestsPageView>(
      await ctx
        .asSub(ADMIN_SUB)
        .get(`${EVENTS}/${event.id}/guests`)
        .query({ q: "curie", offset: 20 })
        .expect(200),
    );
    expect(page).toMatchObject({ items: [], total: 1 });
  });

  it("un téléphone de porte déjà chargé apprend le nom, puis son retrait ; jamais l'adresse", async () => {
    const event = await published();
    const { first } = await dupont(event);
    const token = await doorToken(event.sessionId);
    const session = jsonBody<FolieEventDoorSessionView>(await door(token, "session").expect(200));
    expect(session.tickets.every(({ attendeeName }) => attendeeName === null)).toBe(true);
    await attribute(first, MARIE).expect(204);
    const named = await door(token, `changes?since=${session.cursor}`).expect(200);
    const learned = jsonBody<FolieEventDoorChangesView>(named);
    expect(learned.tickets).toMatchObject([
      { id: first, holderName: "Dupont", attendeeName: "Marie Curie" },
    ]);
    expect(named.text).not.toContain("marie@example.fr");
    await attribute(first, null).expect(204);
    const removed = jsonBody<FolieEventDoorChangesView>(
      await door(token, `changes?since=${learned.cursor}`).expect(200),
    );
    expect(removed.tickets).toMatchObject([{ id: first, attendeeName: null }]);
  });

  it("la porte cherche par le nom attribué comme par celui de l'acheteur", async () => {
    const event = await published();
    const { first } = await dupont(event);
    await attribute(first, MARIE).expect(204);
    const token = await doorToken(event.sessionId);
    expect((await door(token, "search?q=curie").expect(200)).text).toContain(first);
    expect((await door(token, "search?q=dupont").expect(200)).text).toContain(first);
  });

  it("les places restent comptées à l'acheteur, pas à la personne attribuée", async () => {
    const event = await published();
    const { first, email } = await dupont(event);
    await attribute(first, MARIE).expect(204);
    expect(await validTickets(ctx, event.sessionId, email)).toBe(2);
    expect(await validTickets(ctx, event.sessionId, MARIE.email)).toBe(0);
  });

  it("un billet annulé refuse, un nom vide aussi", async () => {
    const event = await published();
    const { first, second } = await dupont(event);
    await cancelTicket(ctx, first).expect(204);
    const refused = await attribute(first, MARIE).expect(409);
    expect(refused.body).toMatchObject({ code: "folie_event.tickets.not_attributable" });
    await attribute(second, { name: " ", email: null }).expect(400);
  });

  it("le mur : Paul attribue aux Arcs, et ne voit pas le billet d'une autre société", async () => {
    const mine = await dupont(await published());
    const other = await dupont(await published(isere));
    await attribute(mine.first, MARIE, PAUL_SUB).expect(204);
    await attribute(other.first, MARIE, PAUL_SUB).expect(404);
    const row = await ctx.prisma.folieEventTicket.findUniqueOrThrow({ where: { id: other.first } });
    expect(row.attendeeName).toBeNull();
  });

  it("la base refuse une adresse sans nom", async () => {
    const { first } = await dupont(await published());
    await expect(
      ctx.prisma.folieEventTicket.update({
        where: { id: first },
        data: { attendeeEmail: "seule@example.fr" },
      }),
    ).rejects.toThrow(/ticket_attendee_named/u);
  });
});
