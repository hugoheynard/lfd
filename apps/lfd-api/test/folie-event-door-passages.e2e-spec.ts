/**
 * E2E des **passages à la porte** de Folie Event (`plan-e3.md`, lot E3.3b,
 * § 2, § 6.2, § 6.3 et § 6.5) : un passage est un fait, toujours enregistré
 * puis classé ; un lot rejoué ne compte rien deux fois ; deux portes, une
 * entrée et un double ; un billet entré ne se rend plus, reste entré quand la
 * soirée s'annule, et compte au plafond, au quota et au bilan. Le mur est
 * celui de l'accès, et aucune réponse ne porte d'e-mail.
 */
import type { FolieEventDoorOpenedView } from "../src/folie-event/ticketing/door/application/door-access.views.js";
import type {
  FolieEventDoorPassagesView,
  FolieEventDoorSessionView,
} from "../src/folie-event/ticketing/door/application/door-session.views.js";
import { TicketSigner } from "../src/folie-event/ticketing/keys/domain/ticket-signer.js";
import type { FolieEventPublicTicketsView } from "@lfd/folie-event-contracts";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  cancelTicket,
  offer,
  offerBody,
  offered,
  recipient,
  reportOf,
  setQuota,
} from "./folie-event-guests-scene.js";
import {
  accessOf,
  body,
  giveBack,
  myTickets,
  nextEmail,
  nextIp,
  register,
  ticketIdsOf,
} from "./folie-event-registration-scene.js";
import { EVENT_ROOT, eventScene, poster } from "./folie-event-scene.js";
import { READY, move, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ADMIN_SUB = "staff-e2e";
const DOOR = "/folie-event/door";
const DOOR_HEADER = "x-folie-event-door-token";
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;
let passageNumber = 0;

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
  image = await poster(ctx, 943);
});

async function published(legalEntityId = arcs, title = "Années 80"): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, legalEntityId, image, { capacity: 40, title });
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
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

async function registered(event: ReadyEvent, name = "Ana Lopez", count = 1, email = nextEmail()) {
  const sent = body(event, { name, email, lines: [{ ticketTypeId: event.ticketTypeId, count }] });
  await register(ctx, event.slug, sent).expect(202);
  return { email, requestId: sent.requestId, ids: await ticketIdsOf(ctx, sent.requestId) };
}

const qrOf = (ticketId: string) => ctx.app.get(TicketSigner, { strict: false }).sign(ticketId);

function entry(ticketId: string, deviceAt = new Date()): Record<string, string> {
  passageNumber += 1;
  return {
    clientId: `p-${String(passageNumber)}`,
    deviceAt: deviceAt.toISOString(),
    kind: "ticket_entry",
    qr: qrOf(ticketId),
  };
}

const send = (token: string, passages: readonly object[], since = "0") =>
  ctx
    .http()
    .post(`${DOOR}/passages`)
    .set("x-lfc-client-ip", nextIp())
    .set(DOOR_HEADER, token)
    .send({ since, passages });

async function sent(token: string, passages: readonly object[], since = "0") {
  return jsonBody<FolieEventDoorPassagesView>(await send(token, passages, since).expect(200));
}

const outcomes = (view: FolieEventDoorPassagesView) => view.results.map(({ outcome }) => outcome);

const door = (token: string, path: string) =>
  ctx.http().get(`${DOOR}/${path}`).set("x-lfc-client-ip", nextIp()).set(DOOR_HEADER, token);

const stateOf = async (id: string) =>
  (await ctx.prisma.folieEventTicket.findUniqueOrThrow({ where: { id } })).state;

describe("Folie Events — un passage est un fait", () => {
  it("le même lot envoyé deux fois ne compte qu'une entrée, à l'heure du serveur", async () => {
    const event = await published();
    const { ids } = await registered(event);
    const [ticketId = ""] = ids;
    const token = await doorToken(event.sessionId);
    const batch = [
      entry(ticketId),
      { clientId: "w1", deviceAt: new Date().toISOString(), kind: "walk_in" },
    ];

    const first = await sent(token, batch);
    const again = await sent(token, batch);
    expect(outcomes(first)).toEqual(["admitted", "walk_in"]);
    expect(again.results).toEqual(first.results);
    expect(await ctx.prisma.folieEventDoorPassage.count()).toBe(2);
    const row = await ctx.prisma.folieEventTicket.findUniqueOrThrow({ where: { id: ticketId } });
    expect(row).toMatchObject({ state: "used", firstEntryAt: clock.now() });
    const view = jsonBody<FolieEventDoorSessionView>(await door(token, "session").expect(200));
    expect(view.presence).toMatchObject({ ticketEntries: 1, walkIns: 1, exits: 0, present: 2 });
    expect(view.tickets).toEqual([
      expect.objectContaining({
        id: ticketId,
        state: "used",
        firstEntryAt: clock.now().toISOString(),
      }),
    ]);
  });

  it("deux portes envoient la même entrée : une `admitted`, une `duplicate` ; chacune apprend l'autre", async () => {
    const event = await published();
    const [ticketId = ""] = (await registered(event)).ids;
    const [doorA, doorB] = [await doorToken(event.sessionId), await doorToken(event.sessionId)];
    const answers = await Promise.all([
      sent(doorA, [entry(ticketId)]),
      sent(doorB, [entry(ticketId)]),
    ]);
    expect(answers.flatMap(outcomes).sort()).toEqual(["admitted", "duplicate"]);
    const seen = jsonBody<FolieEventDoorPassagesView>(await send(doorA, [], "0").expect(200));
    expect(seen.changes.passages.map(({ outcome }) => outcome).sort()).toEqual([
      "admitted",
      "duplicate",
    ]);
    expect(seen.changes.tickets).toEqual([
      expect.objectContaining({ id: ticketId, state: "used" }),
    ]);
  });

  it("un identifiant inconnu sort `unknown`, une signature fausse aussi, sans faire échouer le lot", async () => {
    const event = await published();
    const token = await doorToken(event.sessionId);
    const at = new Date().toISOString();
    const view = await sent(token, [
      { clientId: "u1", deviceAt: at, kind: "ticket_entry", ticketId: "inconnu" },
      { clientId: "u2", deviceAt: at, kind: "ticket_entry", qr: "k.faux.AAAA" },
      { clientId: "x1", deviceAt: at, kind: "exit" },
    ]);
    expect(outcomes(view)).toEqual(["unknown", "unknown", "exit"]);
  });

  it("refuse un lot de plus de 500, ou mal formé, avant d'écrire", async () => {
    const event = await published();
    const token = await doorToken(event.sessionId);
    const at = new Date().toISOString();
    const many = Array.from({ length: 501 }, (_, i) => ({
      clientId: `w${String(i)}`,
      deviceAt: at,
      kind: "walk_in",
    }));
    await send(token, many).expect(400);
    await send(token, [{ clientId: "w", deviceAt: at, kind: "ticket_entry" }]).expect(400);
    expect(await ctx.prisma.folieEventDoorPassage.count()).toBe(0);
  });
});

describe("Folie Events — le mur de la porte", () => {
  it("un QR valide d'une autre société sort `foreign`, et la réponse n'en dit rien", async () => {
    const home = await published();
    const elsewhere = await published(isere, "Rétro");
    const other = await registered(elsewhere, "Zoé Isère", 1, nextEmail("zoe"));
    const [foreignId = ""] = other.ids;
    const token = await doorToken(home.sessionId);
    const answer = await send(token, [entry(foreignId)]).expect(200);
    expect(outcomes(jsonBody<FolieEventDoorPassagesView>(answer))).toEqual(["foreign"]);
    expect(answer.text).not.toContain("Zoé");
    expect(answer.text).not.toContain("@");
    expect(answer.text).not.toContain("Rétro");
    expect(await stateOf(foreignId)).toBe("valid");
  });

  it("après la fin de la séance : scanner est refusé, déposer est accepté et marqué", async () => {
    const event = await published();
    const [ticketId = ""] = (await registered(event)).ids;
    const token = await doorToken(event.sessionId);
    const { scanUntil, depositUntil } = await ctx.prisma.folieEventDoorAccess.findFirstOrThrow({
      where: { sessionId: event.sessionId },
    });
    clock.set(new Date(scanUntil.getTime() + MINUTE_MS));
    await door(token, "session").expect(403);
    const during = new Date(scanUntil.getTime() - MINUTE_MS);
    const late = new Date(scanUntil.getTime() + MINUTE_MS);
    const view = await sent(token, [
      entry(ticketId, during),
      { clientId: "w-late", deviceAt: late.toISOString(), kind: "walk_in" },
    ]);
    expect(view.results.map(({ outcome, afterService }) => [outcome, afterService])).toEqual([
      ["admitted", false],
      ["walk_in", true],
    ]);
    // Déposer ne donne rien à lire : ni clé, ni billet, ni nom, même depuis le premier curseur.
    expect(view.changes).toEqual({
      keys: null,
      ticketTypes: [],
      tickets: [],
      passages: [],
      cursor: "0",
      complete: true,
    });

    clock.set(new Date(depositUntil.getTime() + DAY_MS));
    await send(token, [
      { clientId: "w-gone", deviceAt: late.toISOString(), kind: "walk_in" },
    ]).expect(403);
  });

  it("aucune réponse de la porte ne contient d'e-mail", async () => {
    const event = await published();
    const ana = await registered(event, "Ana Lopez", 2, nextEmail("ana"));
    const token = await doorToken(event.sessionId);
    const texts = [
      (
        await send(
          token,
          ana.ids.map((id) => entry(id)),
        ).expect(200)
      ).text,
      (await door(token, "session").expect(200)).text,
      (await door(token, "changes?since=0").expect(200)).text,
    ].join("\n");
    expect(texts).not.toContain("@");
    expect(texts).not.toContain(ana.email);
  });
});

describe("Folie Events — un billet entré", () => {
  it("rendre un billet entré, ou l'annuler par l'équipe : le refus nommé", async () => {
    const event = await published();
    const ana = await registered(event);
    const [ticketId = ""] = ana.ids;
    await sent(await doorToken(event.sessionId), [entry(ticketId)]);
    const refused = await giveBack(ctx, await accessOf(ctx, ana.requestId), ticketId).expect(409);
    expect(refused.body).toMatchObject({
      code: "folie_event.tickets.already_used",
      message: "Ce billet a déjà servi à l'entrée : il ne se rend plus.",
    });
    await cancelTicket(ctx, ticketId).expect(409);
    expect(await stateOf(ticketId)).toBe("used");
    const mine = jsonBody<FolieEventPublicTicketsView>(
      await myTickets(ctx, await accessOf(ctx, ana.requestId)).expect(200),
    );
    expect(mine.tickets).toEqual([
      expect.objectContaining({
        state: "used",
        qr: qrOf(ticketId),
        enteredAt: clock.now().toISOString(),
      }),
    ]);
  });

  it("rendre un billet pendant qu'il entre : l'un des deux seulement", async () => {
    const event = await published();
    const ana = await registered(event);
    const [ticketId = ""] = ana.ids;
    const token = await doorToken(event.sessionId);
    const access = await accessOf(ctx, ana.requestId);
    const [returned, passed] = await Promise.all([
      giveBack(ctx, access, ticketId),
      send(token, [entry(ticketId)]),
    ]);
    const outcome = outcomes(jsonBody<FolieEventDoorPassagesView>(passed))[0];
    const state = await stateOf(ticketId);
    if (returned.status === 204) {
      expect([outcome, state]).toEqual(["cancelled", "cancelled"]);
    } else {
      expect([returned.status, outcome, state]).toEqual([409, "admitted", "used"]);
    }
  });

  it("annuler la soirée après une entrée : le billet entré reste `used`, les autres s'annulent", async () => {
    const event = await published();
    const [entered = "", waiting = ""] = (await registered(event, "Ana Lopez", 2)).ids;
    await sent(await doorToken(event.sessionId), [entry(entered)]);
    await move(ctx, event.id, "cancel", READY + 1, { reason: "Tempête sur la station" }).expect(
      204,
    );
    expect([await stateOf(entered), await stateOf(waiting)]).toEqual(["used", "cancelled"]);
  });

  it("une annulation de soirée et un lot de passages croisés ne se bloquent pas", async () => {
    const event = await published();
    const people = await Promise.all(
      Array.from({ length: 5 }, (_, i) => registered(event, `Invité ${String(i)}`, 2)),
    );
    const ids = people.flatMap((person) => person.ids);
    const token = await doorToken(event.sessionId);
    const [passed, cancelled] = await Promise.all([
      send(
        token,
        ids.map((id) => entry(id)),
      ),
      move(ctx, event.id, "cancel", READY + 1, { reason: "Tempête sur la station" }),
      send(
        token,
        [...ids].reverse().map((id) => entry(id)),
      ),
    ]);
    expect([passed.status, cancelled.status]).toEqual([200, 204]);
    const rows = await ctx.prisma.folieEventTicket.findMany({ where: { id: { in: ids } } });
    expect(rows.every(({ state }) => state === "used" || state === "cancelled")).toBe(true);
    const admitted = await ctx.prisma.folieEventDoorPassage.count({
      where: { outcome: "admitted" },
    });
    expect(admitted).toBe(rows.filter(({ state }) => state === "used").length);
  });

  it("compte au plafond par adresse, au quota d'offerts et au bilan", async () => {
    const event = await published();
    const ana = nextEmail("ana");
    // Le maximum par commande du tarif (6) est le plafond de l'adresse.
    const mine = await registered(event, "Ana Lopez", 6, ana);
    expect((await setQuota(ctx, event.id, 1)).status).toBe(204);
    const [gift = ""] = await offered(ctx, event.id, offerBody(event, [recipient(nextEmail())]));
    const [first = ""] = mine.ids;
    await sent(await doorToken(event.sessionId), [entry(first), entry(gift)]);

    const capped = body(event, {
      email: ana,
      lines: [{ ticketTypeId: event.ticketTypeId, count: 1 }],
    });
    await register(ctx, event.slug, capped).expect(202);
    expect(
      await ctx.prisma.folieEventRegistration.count({ where: { requestId: capped.requestId } }),
    ).toBe(0);
    const refused = await offer(ctx, event.id, offerBody(event, [recipient(nextEmail())]));
    expect(refused.body).toMatchObject({ code: "folie_event.offers.quota_reached" });
    expect((await reportOf(ctx, event.id)).offered.count).toBe(1);
  });
});
