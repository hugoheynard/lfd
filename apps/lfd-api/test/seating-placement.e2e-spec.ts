/**
 * E2E du **placement** (`plan-de-table.md`, § 3, § 10 et § 14), sur le vrai
 * Postgres : dessiner, ouvrir, placer, déplacer ; deux gestes simultanés sur la
 * dernière chaise ; un billet annulé libère la sienne ; une tablée verrouillée
 * bouge entière ou pas du tout.
 */
import { addDays } from "@lfd/contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { cancelTicket, offerBody, offered, recipient } from "./folie-event-guests-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import {
  EVENTS,
  PARTY_DAY,
  READY,
  move,
  read,
  readyEvent,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import {
  ADMIN,
  booked,
  carry,
  gesture,
  openedPlan,
  planOf,
  planPath,
  seatsIn,
  table,
  tableId,
  venueOf,
} from "./seating-scene.js";

let ctx: E2eContext;
let event: ReadyEvent;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  const { arcs } = await eventScene(ctx);
  event = await readyEvent(ctx, arcs, await poster(ctx, 962));
  await move(ctx, event.id, "publish", READY).expect(204);
});

const now = () => planOf(ctx, event.sessionId);
const send = (name: string, body: object) => gesture(ctx, event.sessionId, name, body);

describe("dessiner, ouvrir, placer, déplacer", () => {
  it("la soirée prend une copie de la salle ; ses gestes se relisent et se journalisent", async () => {
    const dupont = await booked(ctx, event, "Dupont", 3);
    const opened = await openedPlan(ctx, event, [table(1, 4), table(2, 4)]);
    expect(opened).toMatchObject({ capacity: 8, guestCount: 3, seatedCount: 0, version: 1 });

    const one = tableId(opened, 1);
    await send("placements", {
      bookingRefs: [dupont.ref],
      tableIds: [one],
      sectionNumber: null,
    }).expect(204);
    const placed = await now();
    expect(Object.values(seatsIn(placed)).sort()).toEqual(["1#1", "1#2", "1#3"]);
    expect(placed).toMatchObject({ seatedCount: 3, version: 2 });

    const [first = "", second = ""] = dupont.tickets;
    const target = { tableId: tableId(opened, 2), seatNumber: 4 };
    await send("guest-moves", { guestRef: first, ...target }).expect(204);
    const taken = await send("guest-moves", { guestRef: second, ...target }).expect(409);
    expect(taken.body).toMatchObject({
      code: "seating.seat.taken",
      message: "La place 4 de la table 2 est prise par un invité de Dupont.",
    });
    expect(seatsIn(await now())[first]).toBe("2#4");

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: event.sessionId, type: { startsWith: "seating_plan." } },
      orderBy: { id: "asc" },
    });
    expect(facts.map(({ type }) => type)).toEqual([
      "seating_plan.opened",
      "seating_plan.bookings_placed",
      "seating_plan.guest_moved",
    ]);
    expect(JSON.stringify(facts.map(({ payload }) => payload))).not.toContain("Dupont");
  });

  it("deux ouvertures simultanées n'ouvrent qu'un plan", async () => {
    const opening = {
      roomId: null,
      setupId: null,
      widthCm: 500,
      lengthCm: 500,
      seatedCategoryIds: [],
    };
    const open = () =>
      ctx.asSub(ADMIN).post(planPath(event.sessionId)).set(INTENT_KEY, freshIntent()).send(opening);
    const answers = await Promise.all([open(), open()]);
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 409]);
  });

  it("les tables du plan : ajouter une fois, renuméroter, refuser de retirer une table occupée", async () => {
    const dupont = await booked(ctx, event, "Dupont", 2);
    await openedPlan(ctx, event, [table(1, 4)]);
    const intent = freshIntent();
    const add = () => send("tables", table(2, 2)).set(INTENT_KEY, intent).expect(201);
    const { id } = jsonBody<{ id: string }>(await add());
    expect(jsonBody<{ id: string }>(await add()).id).toBe(id);

    await send("placements", {
      bookingRefs: [dupont.ref],
      tableIds: [id],
      sectionNumber: null,
    }).expect(204);
    const path = `${planPath(event.sessionId)}/tables/${id}`;
    const occupied = await ctx.asSub(ADMIN).delete(path).expect(409);
    expect(occupied.body).toMatchObject({ code: "seating.table.occupied" });
    await ctx.asSub(ADMIN).put(path).send(table(1, 2)).expect(409);
    await ctx.asSub(ADMIN).put(path).send(table(5, 3)).expect(204);
    await send("releases", { bookingRefs: [dupont.ref] }).expect(204);
    await ctx.asSub(ADMIN).delete(path).expect(204);
    expect((await now()).tables.map(({ number }) => number)).toEqual([1]);
  });

  it("un tarif qui ne s'assoit plus rend ses places", async () => {
    const dupont = await booked(ctx, event, "Dupont", 1);
    const plan = await openedPlan(ctx, event, [table(1, 4)]);
    const where = { bookingRefs: [dupont.ref], tableIds: [tableId(plan, 1)], sectionNumber: null };
    await send("placements", where).expect(204);
    await ctx
      .asSub(ADMIN)
      .put(`${planPath(event.sessionId)}/settings`)
      .send({ seatedCategoryIds: [], servesMeal: true, guestDeadlineHours: 24 })
      .expect(204);
    expect(await now()).toMatchObject({
      seatedCategoryIds: [],
      servesMeal: true,
      guestDeadlineHours: 24,
      bookings: [],
      seatedCount: 0,
    });
    expect(await ctx.prisma.seatingSeatAssignment.count()).toBe(0);
  });
});

describe("deux personnes placent en même temps", () => {
  it("sur la dernière chaise : une seule y arrive, l'autre lit ce qui manque", async () => {
    const dupont = await booked(ctx, event, "Dupont", 1);
    const martin = await booked(ctx, event, "Martin", 1);
    const plan = await openedPlan(ctx, event, [table(7, 1)]);
    const tableIds = [tableId(plan, 7)];
    const answers = await Promise.all(
      [dupont, martin].map(({ ref }) =>
        send("placements", { bookingRefs: [ref], tableIds, sectionNumber: null }),
      ),
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 409]);
    expect(answers.find(({ status }) => status === 409)?.body).toMatchObject({
      message: "Il manque 1 place à la table 7.",
    });
    expect(await now()).toMatchObject({ seatedCount: 1, version: 2 });
  });
});

describe("un billet meurt", () => {
  it("sa chaise se libère toute seule, à la lecture puis pour le suivant", async () => {
    const dupont = await booked(ctx, event, "Dupont", 2);
    const martin = await booked(ctx, event, "Martin", 1);
    const plan = await openedPlan(ctx, event, [table(7, 2)]);
    const tableIds = [tableId(plan, 7)];
    const [gone = "", stays = ""] = dupont.tickets;
    await send("placements", { bookingRefs: [dupont.ref], tableIds, sectionNumber: null }).expect(
      204,
    );
    const before = seatsIn(await now())[stays];
    await send("placements", { bookingRefs: [martin.ref], tableIds, sectionNumber: null }).expect(
      409,
    );

    await cancelTicket(ctx, gone).expect(204);
    const read1 = await now();
    expect(seatsIn(read1)).toEqual({ [stays]: before });
    // Une lecture n'écrit rien : la ligne attend le prochain geste.
    expect(read1.version).toBe(2);
    expect(await ctx.prisma.seatingSeatAssignment.count()).toBe(2);

    await send("placements", { bookingRefs: [martin.ref], tableIds, sectionNumber: null }).expect(
      204,
    );
    const after = await now();
    expect(seatsIn(after)).toMatchObject({ [stays]: before });
    expect(after.seatedCount).toBe(2);
    expect(await ctx.prisma.seatingSeatAssignment.count()).toBe(2);
  });
});

describe("une tablée verrouillée", () => {
  it("part entière sur deux tables, ou pas du tout", async () => {
    const dupont = await booked(ctx, event, "Dupont", 3);
    const martin = await booked(ctx, event, "Martin", 2);
    const plan = await openedPlan(ctx, event, [table(7, 3), table(8, 3)]);
    const [seven, eight] = [tableId(plan, 7), tableId(plan, 8)];
    const formed = await send("parties", { bookingRefs: [dupont.ref, martin.ref] }).expect(201);
    const party = jsonBody<{ id: string }>(formed).id;
    const lock = (locked: boolean) =>
      ctx
        .asSub(ADMIN)
        .put(`${planPath(event.sessionId)}/parties/${party}/lock`)
        .send({ locked })
        .expect(204);
    await lock(true);

    const alone = { bookingRefs: [dupont.ref], tableIds: [seven], sectionNumber: null };
    const refused = await send("placements", alone).expect(409);
    expect(refused.body).toMatchObject({ message: "Il manque 2 places à la table 7." });
    expect((await now()).seatedCount).toBe(0);

    await send("placements", { ...alone, tableIds: [seven, eight] }).expect(204);
    const placed = await now();
    expect(placed.seatedCount).toBe(5);
    expect(placed.parties).toMatchObject([{ id: party, locked: true, scattered: true }]);

    const [guestRef = ""] = martin.tickets;
    const moving = { guestRef, tableId: eight, seatNumber: 3 };
    const locked = await send("guest-moves", moving).expect(409);
    expect(locked.body).toMatchObject({ code: "seating.party.locked" });
    await lock(false);
    await send("guest-moves", moving).expect(204);

    await send(`parties/${party}/detachments`, { bookingRef: martin.ref }).expect(204);
    const detached = await now();
    expect(detached.parties).toEqual([]);
    expect(detached.seatedCount).toBe(5);
  });

  it("réunir deux tablées les fusionne en base, verrou compris", async () => {
    const [a, b, c, d] = await Promise.all(
      ["A", "B", "C", "D"].map((name) => booked(ctx, event, name, 1)),
    ).then((all) => all.map(({ ref }) => ref));
    await openedPlan(ctx, event, []);
    const form = async (...bookingRefs: (string | undefined)[]) =>
      jsonBody<{ id: string }>(await send("parties", { bookingRefs }).expect(201)).id;
    const first = await form(a, b);
    const second = await form(c, d);
    await ctx
      .asSub(ADMIN)
      .put(`${planPath(event.sessionId)}/parties/${second}/lock`)
      .send({ locked: true })
      .expect(204);
    expect(await form(b, c)).toBe(first);
    const { parties } = await now();
    expect(parties).toHaveLength(1);
    expect(parties[0]).toMatchObject({ id: first, locked: true });
    expect([...(parties[0]?.bookingRefs ?? [])].sort()).toEqual([a, b, c, d].sort());
  });
});

describe("un report", () => {
  it("la nouvelle séance garde les références des réservations, l'offre par sa racine", async () => {
    const dupont = await booked(ctx, event, "Dupont", 1);
    const [invited = ""] = await offered(
      ctx,
      event.id,
      offerBody(event, [recipient("vip@example.fr")]),
    );
    const { offerId } = await ctx.prisma.folieEventTicket.findUniqueOrThrow({
      where: { id: invited },
    });
    await openedPlan(ctx, event, [table(1, 4)]);
    const refsOf = async (sessionId: string) =>
      (await planOf(ctx, sessionId)).bookings.map(({ ref }) => ref).sort();
    const expected = [`offer:${offerId ?? ""}`, dupont.ref].sort();
    expect(await refsOf(event.sessionId)).toEqual(expected);

    await move(ctx, event.id, "pause", (await read(ctx, event.id)).version).expect(204);
    await ctx
      .asSub(ADMIN)
      .post(`${EVENTS}/${event.id}/sessions/${event.sessionId}/reschedule`)
      .send({
        version: (await read(ctx, event.id)).version,
        session: {
          day: addDays(PARTY_DAY, 7),
          startTime: "21:00",
          durationMinutes: 240,
          doorsMinutesBefore: 30,
          capacity: 10,
        },
        venueId: await venueOf(ctx, event),
      })
      .expect((response) => {
        expect(response.status).toBeLessThan(300);
      });
    const [moved] = (await read(ctx, event.id)).sessions;
    const target = moved?.id ?? "";
    expect(target).not.toBe(event.sessionId);
    await carry(ctx, target, event.sessionId).expect(204);
    expect(await refsOf(target)).toEqual(expected);
  });
});
