/**
 * E2E de la **reprise d'un plan** et de la **table au scan** (`plan-de-table.md`,
 * § 10 et lot T6), sur le vrai Postgres : un report garde ses places, ses codes, ses
 * célébrations et ses allergies ; l'effacement les épargne jusque-là, puis passe.
 */
import type { SeatingPlanLookupView } from "@lfd/backoffice-contracts";
import { addDays } from "@lfd/contracts";
import type { FolieEventTableView } from "@lfd/folie-event-contracts";

import { weekdayOf } from "../src/folie-event/programme/recurring/domain/services/recurring-calendar.js";
import type {
  FolieEventDoorFoundTicketView,
  FolieEventDoorTablesView,
} from "../src/folie-event/ticketing/door/application/door-session.views.js";
import type { FolieEventDoorOpenedView } from "../src/folie-event/ticketing/door/application/door-access.views.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { nextIp } from "./folie-event-registration-scene.js";
import { EVENT_ROOT, eventScene, poster } from "./folie-event-scene.js";
import {
  move,
  PARTY_DAY,
  READY,
  readyEvent,
  venue,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import {
  ADMIN,
  booked,
  buyer,
  carry,
  gesture,
  guest,
  guestLink,
  hireLise,
  LISE,
  openedPlan,
  partyCode,
  planOf,
  planPath,
  rescheduled,
  seatsIn,
  serveMeal,
  table,
  tableId,
  type Booked,
} from "./seating-scene.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;
let event: ReadyEvent;
let dupont: Booked;
let martin: Booked;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  image = await poster(ctx, 976);
  event = await readyEvent(ctx, arcs, image);
  await move(ctx, event.id, "publish", READY).expect(204);
  dupont = await booked(ctx, event, "Dupont", 2);
  martin = await booked(ctx, event, "Martin", 1);
});

/** Dupont et Martin réunis, verrouillés, assis table 3 ; une fête, et une allergie. */
async function prepared(): Promise<void> {
  const opened = await openedPlan(ctx, event, [table(3, 6), table(5, 4)]);
  await serveMeal(ctx, event);
  const { id } = jsonBody<{ id: string }>(
    await gesture(ctx, event.sessionId, "parties", {
      bookingRefs: [dupont.ref, martin.ref],
    }).expect(201),
  );
  const admin = ctx.asSub(ADMIN);
  await admin
    .put(`${planPath(event.sessionId)}/parties/${id}/lock`)
    .send({ locked: true })
    .expect(204);
  await gesture(ctx, event.sessionId, "placements", {
    bookingRefs: [dupont.ref],
    tableIds: [tableId(opened, 3)],
    sectionNumber: null,
  }).expect(204);
  await admin
    .put(`${planPath(event.sessionId)}/bookings/${dupont.ref}/celebration`)
    .send({ kind: "birthday", note: "40 ans", guestRef: dupont.tickets[0], surprise: false })
    .expect(204);
  await declare(event.sessionId, dupont.tickets[0] ?? "");
}

const declare = (sessionId: string, ticketId: string) =>
  ctx
    .asSub(ADMIN)
    .put(`${planPath(sessionId)}/guests/${ticketId}/allergies`)
    .send({
      answer: "declared",
      choices: [{ kind: "entry", key: "SH" }],
      note: "",
      consentGiven: true,
      consentVersion: "draft-1",
    })
    .expect(204);

const sweep = () =>
  ctx
    .http()
    .post("/seating/admin/sweep")
    .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
    .expect(200);

async function kept(): Promise<readonly string[]> {
  const answers = await ctx.prisma.seatingGuestAllergies.findMany();
  const celebrations = await ctx.prisma.seatingBookingCelebration.findMany();
  return [...answers, ...celebrations].map(({ subjectId }) => subjectId);
}

/** L'ancien billet → celui qui le remplace. */
async function replacementOf(ticketId: string): Promise<string> {
  const row = await ctx.prisma.folieEventTicket.findFirstOrThrow({
    where: { reissuedFrom: ticketId },
  });
  return row.id;
}

async function endedDaysAgo(sessionId: string, days: number): Promise<void> {
  await ctx.prisma.folieEventSession.update({
    where: { id: sessionId },
    data: {
      doorsAt: new Date(daysAgo(days + 2)),
      startsAt: new Date(daysAgo(days + 1)),
      endsAt: new Date(daysAgo(days)),
    },
  });
}

async function lookup(sessionId: string): Promise<SeatingPlanLookupView> {
  return jsonBody<SeatingPlanLookupView>(
    await ctx.asSub(ADMIN).get(planPath(sessionId)).expect(200),
  );
}

describe("d'un report", () => {
  it("tout suit les billets neufs ; le code partagé avant marche après", async () => {
    await prepared();
    const code = await partyCode(ctx, martin.ref);
    const before = await planOf(ctx, event.sessionId);
    const next = await rescheduled(ctx, event);
    expect((await lookup(next)).sources).toMatchObject([
      { subject: { id: event.sessionId }, carriesGuests: true, tableCount: 2 },
    ]);
    await buyer(ctx, dupont.ref)("get", "table").expect(404);

    await sweep();
    expect(await kept()).toEqual([event.sessionId, event.sessionId]);

    await carry(ctx, next, event.sessionId).expect(204);
    const after = await planOf(ctx, next);
    const seats = seatsIn(before);
    for (const ticketId of [...dupont.tickets, ...martin.tickets]) {
      expect(seatsIn(after)[await replacementOf(ticketId)]).toBe(seats[ticketId]);
    }
    expect(after.parties).toMatchObject([{ locked: true }]);
    expect(after).toMatchObject({ servesMeal: true, guestDeadlineHours: 48 });
    expect(after.celebrations).toMatchObject([
      { note: "40 ans", guestRef: await replacementOf(dupont.tickets[0] ?? "") },
    ]);
    expect(await kept()).toEqual([next, next]);
    await sweep();
    expect(await kept()).toEqual([next, next]);
    expect((await lookup(next)).sources).toEqual([]);
    const again = await carry(ctx, next, event.sessionId).expect(409);
    expect(again.body).toMatchObject({ code: "seating.plan.already_open" });

    const mine = await buyer(ctx, martin.ref)("get", "table").expect(200);
    expect(jsonBody<FolieEventTableView>(mine)).toMatchObject({ code, partySize: 3 });
  });

  it("un plan neuf est refusé tant que l'ancien attend sa reprise", async () => {
    await openedPlan(ctx, event, []);
    const next = await rescheduled(ctx, event);
    const refused = await ctx
      .asSub(ADMIN)
      .post(planPath(next))
      .set(INTENT_KEY, freshIntent())
      .send({ roomId: null, setupId: null, widthCm: 500, lengthCm: 500, seatedCategoryIds: [] })
      .expect(409);
    expect(refused.body).toMatchObject({ code: "seating.plan.rescheduled_to_carry" });
    await carry(ctx, next, event.sessionId).expect(204);
  });

  it("un ami rejoint avec le code d'avant le report", async () => {
    await openedPlan(ctx, event, []);
    const code = await partyCode(ctx, dupont.ref);
    const next = await rescheduled(ctx, event);
    await carry(ctx, next, event.sessionId).expect(204);
    const joined = await buyer(ctx, martin.ref)("post", "table/join").send({ code }).expect(200);
    expect(joined.body).toEqual({ outcome: "joined", partySize: 3 });
  });

  it("jamais repris, l'ancien sujet s'efface à l'échéance de la nouvelle date, pas avant", async () => {
    await prepared();
    const next = await rescheduled(ctx, event);
    await endedDaysAgo(event.sessionId, 40);
    await endedDaysAgo(next, 29);
    await sweep();
    expect(await kept()).toHaveLength(2);
    await endedDaysAgo(next, 30);
    await sweep();
    expect(await kept()).toEqual([]);
  });

  it("🔴 le billet passé à un autre depuis le report : la réponse ne le suit pas", async () => {
    await prepared();
    const next = await rescheduled(ctx, event);
    const moved = await replacementOf(dupont.tickets[0] ?? "");
    await buyer(ctx, dupont.ref)("put", `${moved}/attendee`)
      .send({ name: "Paul", email: null, samePerson: false })
      .expect(204);
    await carry(ctx, next, event.sessionId).expect(204);
    expect(await ctx.prisma.seatingGuestAllergies.count()).toBe(0);
    expect((await planOf(ctx, next)).celebrations).toMatchObject([{ guestRef: null }]);
  });

  it("le convive retire son accord avant la reprise : la réponse de l'ancien billet s'efface", async () => {
    await prepared();
    await rescheduled(ctx, event);
    const moved = await replacementOf(dupont.tickets[0] ?? "");
    const token = await guestLink(ctx, dupont.ref, moved);
    await guest(ctx, token)("delete", "/allergies").expect(204);
    expect(await ctx.prisma.seatingGuestAllergies.count()).toBe(0);
  });

  it("le mur vaut des deux côtés, et une soirée sans rapport ne se reprend pas", async () => {
    await hireLise(ctx, [arcs]);
    await openedPlan(ctx, event, []);
    const next = await rescheduled(ctx, event);
    const theirs = await readyEvent(ctx, isere, image);
    await openedPlan(ctx, theirs, []);
    await carry(ctx, theirs.sessionId, event.sessionId, LISE).expect(404);
    for (const from of [theirs.sessionId, "absente", next]) {
      const refused = await carry(ctx, next, from, LISE).expect(404);
      expect(refused.body).toMatchObject({ code: "seating.plan.source_not_found" });
    }
    await carry(ctx, next, event.sessionId, LISE).expect(204);
  });
});

describe("d'une autre date du même rendez-vous", () => {
  it("les tables et les réglages ; les tarifs de l'autre date sont écartés", async () => {
    const [thursday, next] = await twoThursdays();
    const opened = await openedPlan(ctx, thursday, [table(3, 6), table(5, 4)]);
    expect(opened.spaces).toMatchObject([{ setupId: expect.any(String) as string }]);
    await serveMeal(ctx, thursday);
    const { sources } = await lookup(next.sessionId);
    expect(sources).toMatchObject([
      { subject: { id: thursday.sessionId }, carriesGuests: false, tableCount: 2 },
    ]);
    await carry(ctx, next.sessionId, thursday.sessionId).expect(204);
    expect(await planOf(ctx, next.sessionId)).toMatchObject({
      spaces: opened.spaces,
      servesMeal: true,
      seatedCategoryIds: [],
      parties: [],
      seatedCount: 0,
      capacity: 10,
    });
  });
});

describe("la table au scan", () => {
  it("le téléphone lit une table et une place, rien d'autre", async () => {
    await prepared();
    const token = await doorToken();
    const door = (path: string) =>
      ctx
        .http()
        .get(`/folie-event/door/${path}`)
        .set("x-lfc-client-ip", nextIp())
        .set("X-Folie-Event-Door-Token", token);
    const answered = await door("tables").expect(200);
    expect(answered.headers["cache-control"]).toBe("no-store");
    const { seats } = jsonBody<FolieEventDoorTablesView>(answered);
    expect(seats).toHaveLength(3);
    expect(Object.keys(seats[0] ?? {}).sort()).toEqual(["seatNumber", "tableNumber", "ticketId"]);
    expect(new Set(seats.map(({ tableNumber }) => tableNumber))).toEqual(new Set([3]));
    const found = jsonBody<readonly FolieEventDoorFoundTicketView[]>(
      await door("search?q=martin").expect(200),
    );
    expect(found).toMatchObject([{ holderName: "Martin", seat: { tableNumber: 3 } }]);
    await ctx.http().get("/folie-event/door/tables").expect(403);
  });
});

async function doorToken(): Promise<string> {
  const issued = await ctx
    .asSub(ADMIN)
    .post(`${EVENT_ROOT}/sessions/${event.sessionId}/door-accesses`)
    .set(INTENT_KEY, freshIntent())
    .send({ label: "Porte A" })
    .expect(201);
  const opened = await ctx
    .http()
    .post("/folie-event/door/open")
    .set("x-lfc-client-ip", nextIp())
    .send({ code: jsonBody<{ openingCode: string }>(issued).openingCode })
    .expect(200);
  return jsonBody<FolieEventDoorOpenedView>(opened).token;
}

/** Deux dates d'un rendez-vous, préparées comme l'équipe les prépare. */
async function twoThursdays(): Promise<readonly [ReadyEvent, ReadyEvent]> {
  const admin = ctx.asSub(ADMIN);
  const declared = await admin
    .post(`${EVENT_ROOT}/recurring-events`)
    .set(INTENT_KEY, freshIntent())
    .send({
      legalEntityId: arcs,
      title: { fr: "Les jeudis" },
      venueId: await venue(ctx, arcs),
      periods: [{ startsOn: PARTY_DAY, endsOn: addDays(PARTY_DAY, 7) }],
      exceptions: [],
      everyWeeks: 1,
      slots: [
        {
          weekdays: [weekdayOf(PARTY_DAY)],
          startTime: "18:00",
          durationMinutes: 300,
          doorsMinutesBefore: 30,
          capacity: 50,
          themeIds: [],
        },
      ],
      opensMinutesBefore: null,
      ticketTypes: [
        {
          name: { fr: "Dîner" },
          priceCents: 0,
          quota: null,
          maxPerOrder: 6,
          salesOpenMinutesBefore: null,
          salesCloseMinutesBefore: null,
        },
      ],
    })
    .expect(201);
  const { id } = jsonBody<{ id: string }>(declared);
  await admin
    .post(`${EVENT_ROOT}/recurring-events/${id}/prepare`)
    .send({ version: 1 })
    .expect((response) => {
      expect(response.status).toBeLessThan(300);
    });
  const rows = await ctx.prisma.folieEventEvent.findMany({
    where: { recurringEventId: id },
    include: { sessions: true, ticketTypes: true },
    orderBy: { originDay: "asc" },
  });
  const [first, second] = rows.map(({ id: eventId, sessions, ticketTypes }) => ({
    id: eventId,
    slug: "",
    sessionId: sessions[0]?.id ?? "",
    ticketTypeId: ticketTypes[0]?.id ?? "",
  }));
  if (first === undefined || second === undefined) {
    throw new RangeError("le rendez-vous a deux dates");
  }
  return [first, second];
}
