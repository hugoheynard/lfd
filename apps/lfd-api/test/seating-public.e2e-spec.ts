/**
 * E2E du **public au plan de table** (`plan-de-table.md`, § 4, § 5, § 10 et § 14),
 * sur le vrai Postgres, sans compte : le code entre amis et les demandes, le lien
 * d'un convive, la célébration. 🔴 Une surprise et une réponse d'allergie ne se
 * lisent sur aucune route publique d'un convive.
 */
import type { FolieEventGuestPageView, FolieEventTableView } from "@lfd/folie-event-contracts";

import { PublicAnswersPolicy } from "../src/seating/guests/domain/public-answers.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { cancelTicket } from "./folie-event-guests-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import { move, READY, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import {
  ADMIN,
  booked,
  buyer,
  gesture,
  guest,
  guestLink,
  openedPlan,
  partyCode,
  planOf,
  planPath,
  serveMeal,
  table,
  tableId,
  type Booked,
} from "./seating-scene.js";

const HOUR_MS = 3_600_000;
const HAZELNUT = { kind: "entry", key: "SH" };

/** L'interrupteur des réponses en ligne : fermé, comme en production ; un test l'ouvre. */
const policy = { open: false };
const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;
let event: ReadyEvent;
let dupont: Booked;
let first: string;
let second: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      { token: PublicAnswersPolicy, value: policy },
    ],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  policy.open = false;
  clock.set(new Date());
  await ctx.reset();
  ({ arcs } = await eventScene(ctx));
  image = await poster(ctx, 975);
  event = await readyEvent(ctx, arcs, image);
  await move(ctx, event.id, "publish", READY).expect(204);
  dupont = await booked(ctx, event, "Dupont", 2);
  [first = "", second = ""] = dupont.tickets;
});

const join = (ref: string, code: string) => buyer(ctx, ref)("post", "table/join").send({ code });

async function tableOf(ref: string): Promise<FolieEventTableView> {
  return jsonBody<FolieEventTableView>(await buyer(ctx, ref)("get", "table").expect(200));
}

async function pageOf(token: string): Promise<FolieEventGuestPageView> {
  return jsonBody<FolieEventGuestPageView>(await guest(ctx, token)("get").expect(200));
}

const celebrate = (body: object = {}) =>
  buyer(ctx, dupont.ref)("put", "table/celebration").send({
    kind: "birthday",
    note: "40 ans, chut",
    ticketId: first,
    surprise: true,
    ...body,
  });

const nameIt = (ticketId: string, name: string | null, samePerson = false) =>
  buyer(ctx, dupont.ref)("put", `${ticketId}/attendee`).send({ name, email: null, samePerson });

async function answer(token: string, over: object = {}) {
  const { allergyOptions } = await pageOf(token);
  return guest(ctx, token)("put", "/allergies").send({
    answer: "declared",
    choices: [HAZELNUT],
    note: "piquante en cuisine",
    consentGiven: true,
    consentVersion: allergyOptions?.consentVersion ?? "draft-1",
    ...over,
  });
}

async function afterDeadline(): Promise<void> {
  const { startsAt } = await ctx.prisma.folieEventSession.findUniqueOrThrow({
    where: { id: event.sessionId },
  });
  clock.set(new Date(startsAt.getTime() - 47 * HOUR_MS));
}

describe("le code entre amis", () => {
  it("rien à préparer tant que l'équipe n'a pas ouvert le plan", async () => {
    const none = await buyer(ctx, dupont.ref)("get", "table").expect(404);
    expect(none.body).toMatchObject({ code: "folie_event.tickets.no_table" });
    await buyer(ctx, dupont.ref)("post", "table/code").expect(404);
  });

  it("deux amis rejoignent en même temps : une seule tablée, et les trois codes valent", async () => {
    await openedPlan(ctx, event, [table(1, 8)]);
    const martin = await booked(ctx, event, "Martin", 1);
    const petit = await booked(ctx, event, "Petit", 3);
    const code = await partyCode(ctx, dupont.ref);
    expect(await partyCode(ctx, dupont.ref)).toBe(code);
    const answers = await Promise.all([join(martin.ref, code), join(petit.ref, code)]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    const { parties } = await planOf(ctx, event.sessionId);
    expect(parties).toHaveLength(1);
    expect(parties[0]?.bookingRefs).toHaveLength(3);
    expect(await tableOf(martin.ref)).toMatchObject({ partySize: 6, request: "none", code: null });

    const leroy = await booked(ctx, event, "Leroy", 1);
    const joined = await join(leroy.ref, await partyCode(ctx, petit.ref)).expect(200);
    expect(joined.body).toEqual({ outcome: "joined", partySize: 7 });
    expect(joined.headers["cache-control"]).toBe("no-store");
  });

  it("deux demandes du même code en même temps n'en créent qu'un", async () => {
    await openedPlan(ctx, event, []);
    const codes = await Promise.all([partyCode(ctx, dupont.ref), partyCode(ctx, dupont.ref)]);
    expect(new Set(codes).size).toBe(1);
  });

  it("une tablée placée : l'équipe refuse, puis accepte ; personne ne bouge", async () => {
    const opened = await openedPlan(ctx, event, [table(4, 8)]);
    await gesture(ctx, event.sessionId, "placements", {
      bookingRefs: [dupont.ref],
      tableIds: [tableId(opened, 4)],
      sectionNumber: null,
    }).expect(204);
    const martin = await booked(ctx, event, "Martin", 1);
    const code = await partyCode(ctx, dupont.ref);
    expect((await join(martin.ref, code).expect(200)).body).toEqual({
      outcome: "pending",
      partySize: null,
    });
    await join(martin.ref, code).expect(200);
    const { requests, tables } = await planOf(ctx, event.sessionId);
    expect(requests).toMatchObject([
      {
        bookingName: "Martin",
        guestCount: 1,
        targetBookingName: "Dupont",
        targetTableNumbers: [4],
      },
    ]);
    const decide = (id: string, accepted: boolean) =>
      ctx
        .asSub(ADMIN)
        .put(`${planPath(event.sessionId)}/requests/${id}`)
        .send({ accepted });
    const [refused] = requests;
    await decide(refused?.id ?? "", false).expect(204);
    await decide(refused?.id ?? "", false).expect(204);
    await decide(refused?.id ?? "", true).expect(409);
    expect((await tableOf(martin.ref)).request).toBe("declined");

    await join(martin.ref, code).expect(200);
    const [again] = (await planOf(ctx, event.sessionId)).requests;
    await decide(again?.id ?? "", true).expect(204);
    const after = await planOf(ctx, event.sessionId);
    expect(after).toMatchObject({ requests: [], tables });
    expect(await tableOf(martin.ref)).toMatchObject({ request: "none", partySize: 3 });
  });

  it("un code inconnu, et celui d'une autre soirée : la même réponse", async () => {
    await openedPlan(ctx, event, []);
    const other = await readyEvent(ctx, arcs, image);
    await move(ctx, other.id, "publish", READY).expect(204);
    await openedPlan(ctx, other, []);
    const theirs = await booked(ctx, other, "Ailleurs", 1);
    const said = async (code: string) => {
      const refused = await join(dupont.ref, code).expect(404);
      return jsonBody<{ readonly code: string; readonly message: string }>(refused);
    };
    const unknown = await said("ZZZZ9999");
    expect(await said(await partyCode(ctx, theirs.ref))).toMatchObject({
      code: unknown.code,
      message: unknown.message,
    });
  });
});

describe("le lien d'un convive", () => {
  it("n'ouvre ni le QR, ni la commande, ni un autre billet ; et l'inverse", async () => {
    const token = await guestLink(ctx, dupont.ref, first);
    const page = await guest(ctx, token)("get").expect(200);
    expect(page.headers["cache-control"]).toBe("no-store");
    expect(Object.keys(jsonBody<object>(page)).sort()).toEqual([
      "allergyOptions",
      "answeredAt",
      "closesAt",
      "eventTitle",
      "name",
      "open",
      "startsAt",
      "venueName",
    ]);
    expect(page.text).not.toMatch(/Dupont|registration|"qr"/u);
    const asBuyer = ctx.http().get("/folie-event/public/tickets");
    await asBuyer.set("X-Folie-Event-Access-Token", token).expect(404);
    await guest(ctx, token.replace(first, second))("get").expect(404);
    await guest(ctx, "faux")("get").expect(404);
    const martin = await booked(ctx, event, "Martin", 1);
    await buyer(ctx, martin.ref)("post", `${first}/guest-link`).expect(404);
    await buyer(ctx, martin.ref)("put", `${first}/attendee`)
      .send({ name: "Eve", email: null, samePerson: false })
      .expect(404);
  });

  it("refait, il tue l'ancien et ne montre aucune réponse, seulement sa date", async () => {
    policy.open = true;
    await openedPlan(ctx, event, []);
    await serveMeal(ctx, event);
    const old = await guestLink(ctx, dupont.ref, first);
    expect((await answer(old)).status).toBe(204);
    const renewed = await guestLink(ctx, dupont.ref, first);
    await guest(ctx, old)("get").expect(404);
    await guest(ctx, old)("delete", "/allergies").expect(404);
    const page = await pageOf(renewed);
    expect(page.answeredAt).not.toBeNull();
    const { allergyOptions: _menu, ...said } = page;
    const read = await buyer(ctx, dupont.ref)("get", "table").expect(200);
    expect(JSON.stringify(said) + read.text).not.toMatch(/"SH"|Noisettes|piquante|declared/u);
    expect(jsonBody<FolieEventTableView>(read).answersOpen).toBe(true);
    expect(jsonBody<FolieEventTableView>(read).guests).toEqual(
      expect.arrayContaining([
        { ticketId: first, name: null, answered: true },
        { ticketId: second, name: null, answered: false },
      ]),
    );
  });

  it("il se nomme sans perdre sa réponse ; un autre nommé à sa place, si", async () => {
    policy.open = true;
    await openedPlan(ctx, event, []);
    await serveMeal(ctx, event);
    const token = await guestLink(ctx, dupont.ref, first);
    expect((await answer(token)).status).toBe(204);
    await guest(ctx, token)("put", "/name").send({ name: "Marie" }).expect(204);
    await guest(ctx, token)("put", "/name").send({ name: "Marie Curie" }).expect(204);
    expect(await pageOf(token)).toMatchObject({ name: "Marie Curie" });
    expect((await pageOf(token)).answeredAt).not.toBeNull();

    await nameIt(first, "Paul").expect(204);
    await guest(ctx, token)("get").expect(404);
    const paul = await pageOf(await guestLink(ctx, dupont.ref, first));
    expect(paul).toMatchObject({ name: "Paul", answeredAt: null });
  });

  it("corriger un nom garde l'adresse déjà donnée ; une autre personne ne l'hérite pas", async () => {
    const send = (name: string, email: string | null, samePerson: boolean) =>
      buyer(ctx, dupont.ref)("put", `${first}/attendee`)
        .send({ name, email, samePerson })
        .expect(204);
    const kept = () =>
      ctx.prisma.folieEventTicket.findUniqueOrThrow({
        where: { id: first },
        select: { attendeeName: true, attendeeEmail: true },
      });
    await send("Mari", "marie@example.fr", false);
    await send("Marie", null, true);
    expect(await kept()).toEqual({ attendeeName: "Marie", attendeeEmail: "marie@example.fr" });
    await send("Zoé", null, false);
    expect(await kept()).toEqual({ attendeeName: "Zoé", attendeeEmail: null });
  });

  it("un billet annulé ne se lit plus, mais sa réponse s'efface encore", async () => {
    policy.open = true;
    await openedPlan(ctx, event, []);
    await serveMeal(ctx, event);
    const token = await guestLink(ctx, dupont.ref, first);
    expect((await answer(token)).status).toBe(204);
    await cancelTicket(ctx, first).expect(204);
    await guest(ctx, token)("get").expect(404);
    await guest(ctx, token)("delete", "/allergies").expect(204);
    expect(await ctx.prisma.seatingGuestAllergies.count()).toBe(0);
  });

  it("sans plan de table, il dit qui vient, jusqu'au début de la soirée", async () => {
    const token = await guestLink(ctx, dupont.ref, first);
    const page = await pageOf(token);
    expect(page).toMatchObject({ open: true, closesAt: page.startsAt, allergyOptions: null });
    await guest(ctx, token)("put", "/name").send({ name: "Marie" }).expect(204);
    await nameIt(second, "Paul").expect(204);
  });
});

describe("🔴 les allergies en ligne sont fermées", () => {
  it("l'acheteur sait que personne ne peut répondre en ligne", async () => {
    await openedPlan(ctx, event, []);
    await serveMeal(ctx, event);
    const read = await buyer(ctx, dupont.ref)("get", "table").expect(200);
    expect(jsonBody<FolieEventTableView>(read)).toMatchObject({
      servesMeal: true,
      answersOpen: false,
    });
  });

  it("pas de liste, rien ne s'enregistre ; effacer marche", async () => {
    await openedPlan(ctx, event, []);
    await serveMeal(ctx, event);
    const token = await guestLink(ctx, dupont.ref, first);
    expect((await pageOf(token)).allergyOptions).toBeNull();
    const refused = await answer(token);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: "seating.online.answers_closed" });
    expect(await ctx.prisma.seatingGuestAllergies.count()).toBe(0);
    await guest(ctx, token)("delete", "/allergies").expect(204);
  });
});

describe("la célébration", () => {
  it("l'acheteur la voit et l'efface ; une surprise n'est sur aucune route de convive", async () => {
    await openedPlan(ctx, event, []);
    await celebrate().expect(204);
    expect((await tableOf(dupont.ref)).celebration).toEqual({
      kind: "birthday",
      note: "40 ans, chut",
      ticketId: first,
      surprise: true,
    });
    const plan = await planOf(ctx, event.sessionId);
    expect(plan.celebrations).toMatchObject([{ bookingName: "Dupont", surprise: true }]);

    const token = await guestLink(ctx, dupont.ref, first);
    const page = await guest(ctx, token)("get").expect(200);
    const named = await guest(ctx, token)("put", "/name").send({ name: "Marie" }).expect(204);
    expect(page.text + named.text).not.toMatch(/surprise|chut|birthday|celebration/u);

    await celebrate({ kind: "other", note: " " }).expect(400);
    await buyer(ctx, dupont.ref)("delete", "table/celebration").expect(204);
    expect((await tableOf(dupont.ref)).celebration).toBeNull();
  });
});

describe("la date limite", () => {
  it("passée, toute écriture est refusée en clair ; effacer sa réponse, jamais", async () => {
    policy.open = true;
    await openedPlan(ctx, event, []);
    await serveMeal(ctx, event);
    const token = await guestLink(ctx, dupont.ref, first);
    expect((await answer(token)).status).toBe(204);
    await afterDeadline();
    expect(await tableOf(dupont.ref)).toMatchObject({ open: false });
    expect(await pageOf(token)).toMatchObject({ open: false });
    const own = buyer(ctx, dupont.ref);
    for (const refused of [
      await own("post", "table/code"),
      await join(dupont.ref, "ABCD2345"),
      await celebrate(),
      await own("delete", "table/celebration"),
      await nameIt(first, "Paul"),
      await own("post", `${first}/guest-link`),
      await guest(ctx, token)("put", "/name").send({ name: "Marie" }),
      await answer(token),
    ]) {
      expect(refused.status).toBe(409);
      expect(jsonBody<{ message: string }>(refused).message).toMatch(/en ligne sont terminés/u);
    }
    await guest(ctx, token)("delete", "/allergies").expect(204);
    expect(await ctx.prisma.seatingGuestAllergies.count()).toBe(0);
  });
});

describe("le journal", () => {
  it("dit « un client », sans nom, ni code, ni contenu", async () => {
    await openedPlan(ctx, event, []);
    const code = await partyCode(ctx, dupont.ref);
    const martin = await booked(ctx, event, "Martin", 1);
    await join(martin.ref, code).expect(200);
    await celebrate().expect(204);
    await nameIt(second, "Marguerite").expect(204);
    const token = await guestLink(ctx, dupont.ref, first);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { actorType: "customer" },
      orderBy: { id: "asc" },
    });
    expect(facts.map(({ type }) => type)).toEqual([
      "seating_plan.party_code_created",
      "seating_plan.party_joined",
      "seating_celebration.recorded",
      "folie_event_ticket.attributed",
      "folie_event_ticket.guest_link_renewed",
    ]);
    const written = JSON.stringify(facts.map(({ payload, actorId }) => [payload, actorId]));
    for (const secret of [code, token, "chut", "Marguerite", "Dupont", "Martin"]) {
      expect(written).not.toContain(secret);
    }
  });
});
