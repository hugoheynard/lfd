/**
 * E2E des **billets offerts** de Folie Event (`plan-e2.md`, lot E2.4, § 5.5 et
 * § 8.2) : offrir à une personne ou à une liste, tout ou rien sur la jauge ;
 * la fenêtre de vente ignorée, jamais la jauge ; le quota d'offerts ; le
 * bilan ; le droit des inscrits et le mur entre sociétés sur chaque route.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import {
  cancelTicket,
  hirePaul,
  offer,
  offerBody,
  offered,
  PAUL_SUB,
  recipient,
  report,
  reportOf,
  setQuota,
} from "./folie-event-guests-scene.js";
import { body, nextEmail, register, validTickets } from "./folie-event-registration-scene.js";
import { eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import {
  READY,
  move,
  put,
  read,
  readyEvent,
  takenInBase,
  type ReadyEvent,
  resent,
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
  await hirePaul(ctx, [arcs]);
  image = await poster(ctx, 936);
});

async function published(legalEntityId = arcs, options = {}): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, legalEntityId, image, options);
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

describe("Folie Events — offrir des billets", () => {
  it("à une personne : des billets « invitation » émis par leur offre, qui prennent leur place", async () => {
    const event = await published();
    const sent = offerBody(event, [recipient(nextEmail("presse"), { count: 2 })], {
      reason: "press",
      note: "Le Dauphiné",
    });
    const ticketIds = await offered(ctx, event.id, sent);
    expect(ticketIds).toHaveLength(2);
    const rows = await ctx.prisma.folieEventTicket.findMany({
      where: { id: { in: [...ticketIds] } },
      include: { offer: true },
    });
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toMatchObject({
        registrationId: null,
        printMention: "invitation",
        state: "valid",
      });
      expect(row.offer).toMatchObject({ reason: "press", note: "Le Dauphiné", valueCents: 0 });
    }
    expect(await takenInBase(ctx, event.sessionId)).toBe(2);
  });

  it("à une liste : tout ou rien, la jauge comprise", async () => {
    const event = await published(arcs, { capacity: 3 });
    await register(ctx, event.slug, body(event)).expect(202);
    const list = [recipient(nextEmail()), recipient(nextEmail()), recipient(nextEmail())];
    const refused = await offer(ctx, event.id, offerBody(event, list)).expect(409);
    expect(refused.body).toMatchObject({ code: "folie_event.seats.session_full" });
    expect(await ctx.prisma.folieEventTicketOffer.count()).toBe(0);
    expect(await takenInBase(ctx, event.sessionId)).toBe(1);
    const fits = await offered(ctx, event.id, offerBody(event, list.slice(0, 2)));
    expect(fits).toHaveLength(2);
    expect(await validTickets(ctx, event.sessionId)).toBe(3);
    expect(await takenInBase(ctx, event.sessionId)).toBe(3);
  });

  it("hors de la fenêtre de vente : le public est refusé, l'équipe offre quand même", async () => {
    const event = await published();
    const { version, ticketTypes } = await read(ctx, event.id);
    const later = { day: addDays(instantToLocal(new Date()).day, 10), time: "10:00" };
    await put(ctx, event.id, "ticket-types", {
      version,
      ticketTypes: ticketTypes.map((type) => ({
        ...resent(type),
        salesOpenAt: later,
        salesCloseAt: null,
      })),
    }).expect(204);
    await register(ctx, event.slug, body(event)).expect(409);
    const ticketIds = await offered(ctx, event.id, offerBody(event, [recipient(nextEmail())]));
    expect(ticketIds).toHaveLength(1);
  });

  it("un événement en brouillon n'a pas d'offerts", async () => {
    const draft = await readyEvent(ctx, arcs, image);
    const refused = await offer(ctx, draft.id, offerBody(draft, [recipient(nextEmail())]));
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: "folie_event.offers.event_closed" });
  });
});

describe("Folie Events — le quota d'offerts", () => {
  it("au-delà du quota, refus nommé ; enlevé, l'offre passe", async () => {
    const event = await published();
    expect((await setQuota(ctx, event.id, 2)).status).toBe(204);
    expect((await read(ctx, event.id)).offerQuota).toBe(2);
    await offered(ctx, event.id, offerBody(event, [recipient(nextEmail(), { count: 2 })]));
    const refused = await offer(ctx, event.id, offerBody(event, [recipient(nextEmail())]));
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: "folie_event.offers.quota_reached" });
    expect((await setQuota(ctx, event.id, null)).status).toBe(204);
    await offered(ctx, event.id, offerBody(event, [recipient(nextEmail())]));
  });

  it("un quota nul ou négatif est refusé", async () => {
    const event = await published();
    const refused = await setQuota(ctx, event.id, 0);
    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({ code: "folie_event.event.offer_quota_invalid" });
  });

  it("un offert annulé rend sa part du quota", async () => {
    const event = await published();
    expect((await setQuota(ctx, event.id, 1)).status).toBe(204);
    const [ticketId = ""] = await offered(
      ctx,
      event.id,
      offerBody(event, [recipient(nextEmail())]),
    );
    await cancelTicket(ctx, ticketId).expect(204);
    await offered(ctx, event.id, offerBody(event, [recipient(nextEmail())]));
  });
});

describe("Folie Events — le bilan des offerts", () => {
  it("par motif et par personne de l'équipe, valeur des valides, annulés à part", async () => {
    const event = await published();
    await offered(ctx, event.id, offerBody(event, [recipient(nextEmail(), { count: 2 })]));
    const [artist = ""] = await offered(
      ctx,
      event.id,
      offerBody(event, [recipient(nextEmail())], { reason: "artist" }),
    );
    await offered(ctx, event.id, offerBody(event, [recipient(nextEmail())], { reason: "artist" }));
    await cancelTicket(ctx, artist).expect(204);
    const view = await reportOf(ctx, event.id);
    expect(view).toMatchObject({
      offerQuota: null,
      offered: { count: 3, valueCents: 0 },
      cancelledCount: 1,
      byReason: [
        { reason: "artist", count: 1, valueCents: 0 },
        { reason: "press", count: 2, valueCents: 0 },
      ],
    });
    expect(view.byStaff).toHaveLength(1);
    expect(view.byStaff[0]).toMatchObject({ count: 3 });
    expect(view.byStaff[0]?.staffName).not.toBeNull();
  });

  it("rien d'offert : un bilan à zéro ; un événement inconnu : 404", async () => {
    const event = await published();
    expect(await reportOf(ctx, event.id)).toMatchObject({ offered: { count: 0 }, byReason: [] });
    await report(ctx, "evenement-inconnu").expect(404);
  });
});

describe("Folie Events — le droit des inscrits et le mur entre sociétés", () => {
  it("sans le droit des inscrits : 403 pour offrir, lire le bilan, annuler un billet", async () => {
    const event = await published();
    const [ticketId = ""] = await offered(
      ctx,
      event.id,
      offerBody(event, [recipient(nextEmail())]),
    );
    await offer(ctx, event.id, offerBody(event, [recipient(nextEmail())]), MARIE_SUB).expect(403);
    await report(ctx, event.id, MARIE_SUB).expect(403);
    await cancelTicket(ctx, ticketId, "Doublon", MARIE_SUB).expect(403);
    expect((await setQuota(ctx, event.id, 5, PAUL_SUB)).status).toBe(403);
  });

  it("une société que la personne ne gère pas : 404 sur chaque route", async () => {
    const theirs = await published(isere);
    const [ticketId = ""] = await offered(
      ctx,
      theirs.id,
      offerBody(theirs, [recipient(nextEmail())]),
    );
    await offer(ctx, theirs.id, offerBody(theirs, [recipient(nextEmail())]), PAUL_SUB).expect(404);
    await report(ctx, theirs.id, PAUL_SUB).expect(404);
    await cancelTicket(ctx, ticketId, "Doublon", PAUL_SUB).expect(404);
    expect((await setQuota(ctx, theirs.id, 5, MARIE_SUB)).status).toBe(404);
    expect(await validTickets(ctx, theirs.sessionId)).toBe(1);
  });

  it("dans sa société, Paul offre, lit le bilan et annule", async () => {
    const event = await published();
    const sent = offerBody(event, [recipient(nextEmail())]);
    await offer(ctx, event.id, sent, PAUL_SUB).expect(201);
    await report(ctx, event.id, PAUL_SUB).expect(200);
  });
});
