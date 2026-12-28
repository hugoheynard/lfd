/**
 * E2E du **service** (`plan-de-table.md`, § 5, § 11 et § 14), sur le vrai
 * Postgres : les allergies et les célébrations saisies par l'équipe, la fiche de
 * service, et leur effacement. 🔴 Une allergie est une donnée de santé : ni le
 * journal, ni une autre route, ni qui n'a pas le droit ne la voit.
 */
import type {
  AgentReadsView,
  SeatingAllergiesView,
  SeatingAllergyOptionsView,
  SeatingServiceSheetView,
} from "@lfd/backoffice-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { cancelTicket, TICKETS_ADMIN } from "./folie-event-guests-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import { move, READY, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import {
  ADMIN,
  booked,
  gesture,
  hireLise,
  LISE,
  openedPlan,
  planOf,
  planPath,
  serveMeal,
  table,
  tableId,
  type Booked,
} from "./seating-scene.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const HAZELNUT = { kind: "entry", key: "SH" };
const MARIE = { name: "Marie Curie", email: "marie@example.fr" };
const UNANSWERED: SeatingAllergiesView = {
  answer: "unanswered",
  choices: [],
  note: "",
  answeredAt: null,
};

let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;
let event: ReadyEvent;
let dupont: Booked;
let guest: string;
let other: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  await hireLise(ctx, [arcs]);
  image = await poster(ctx, 963);
  event = await readyEvent(ctx, arcs, image);
  await move(ctx, event.id, "publish", READY).expect(204);
  dupont = await booked(ctx, event, "Dupont", 2);
  [guest = "", other = ""] = dupont.tickets;
  await openedPlan(ctx, event, [table(1, 4)]);
  await serveMeal(ctx, event);
});

const at = (path: string, sessionId = event.sessionId) => `${planPath(sessionId)}/${path}`;

async function consentVersion(): Promise<string> {
  const response = await ctx.asSub(ADMIN).get(at("allergy-options")).expect(200);
  return jsonBody<SeatingAllergyOptionsView>(response).consentVersion;
}

async function answer(guestRef: string, over: object = {}, sub = ADMIN) {
  const sent = {
    answer: "declared",
    choices: [HAZELNUT],
    note: "piquante en cuisine",
    consentGiven: true,
    consentVersion: await consentVersion(),
    ...over,
  };
  return ctx
    .asSub(sub)
    .put(at(`guests/${guestRef}/allergies`))
    .send(sent);
}

async function declared(guestRef: string): Promise<void> {
  expect((await answer(guestRef)).status).toBe(204);
}

async function sheet(sub = ADMIN): Promise<SeatingServiceSheetView> {
  const response = await ctx.asSub(sub).get(at("service-sheet")).expect(200);
  return jsonBody<SeatingServiceSheetView>(response);
}

/** Ce que la fiche dit d'un convive ; `undefined` : il n'y est plus. */
async function allergiesOf(ref: string): Promise<SeatingAllergiesView | undefined> {
  const { tables, unseated } = await sheet();
  return [...tables.flatMap(({ guests }) => guests), ...unseated].find((one) => one.ref === ref)
    ?.allergies;
}

const attribute = (ticketId: string, body: object) =>
  ctx.asSub(ADMIN).put(`${TICKETS_ADMIN}/${ticketId}/attendee`).send(body).expect(204);

const celebrate = (note = "40 ans", guestRef: string | null = null) =>
  ctx
    .asSub(LISE)
    .put(at(`bookings/${dupont.ref}/celebration`))
    .send({ kind: "birthday", note, guestRef, surprise: true });

const sweep = () =>
  ctx.http().post("/seating/admin/sweep").set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN);

const kept = async () => [
  await ctx.prisma.seatingGuestAllergies.count(),
  await ctx.prisma.seatingBookingCelebration.count(),
];

async function endedDaysAgo(days: number): Promise<void> {
  await ctx.prisma.folieEventSession.update({
    where: { id: event.sessionId },
    data: {
      doorsAt: new Date(daysAgo(days + 2)),
      startsAt: new Date(daysAgo(days + 1)),
      endsAt: new Date(daysAgo(days)),
    },
  });
}

describe("la fiche de service", () => {
  it("dit à chaque table qui est allergique à quoi, ce qu'on fête, et qui n'a pas répondu", async () => {
    const plan = await planOf(ctx, event.sessionId);
    await gesture(ctx, event.sessionId, "placements", {
      bookingRefs: [dupont.ref],
      tableIds: [tableId(plan, 1)],
      sectionNumber: null,
    }).expect(204);
    await declared(guest);
    await celebrate("40 ans", guest).expect(204);
    const read = await sheet();
    expect(read).toMatchObject({
      servesMeal: true,
      allergiesVisible: true,
      unseated: [],
      totals: [
        { label: "Noisettes", guestCount: 1 },
        { label: "Précision écrite, à lire", guestCount: 1 },
      ],
      unansweredCount: 1,
    });
    expect(read.tables[0]?.celebrations).toMatchObject([
      { bookingName: "Dupont", kind: "birthday", note: "40 ans", guestRef: guest, surprise: true },
    ]);
    expect(await allergiesOf(guest)).toMatchObject({
      answer: "declared",
      choices: [{ ...HAZELNUT, label: "Noisettes" }],
      note: "piquante en cuisine",
    });
    expect(await allergiesOf(other)).toEqual(UNANSWERED);
  });

  it("sans `seating_allergies`, le champ est absent, et l'empreinte ne trahit rien", async () => {
    const before = await sheet(LISE);
    const adminBefore = await sheet();
    await declared(guest);
    const after = await ctx.asSub(LISE).get(at("service-sheet")).expect(200);
    const view = jsonBody<SeatingServiceSheetView>(after);
    expect(view).toMatchObject({ allergiesVisible: false, totals: [], unansweredCount: null });
    expect(view.unseated).toHaveLength(2);
    expect(view.unseated.some((one) => "allergies" in one)).toBe(false);
    expect(after.text).not.toMatch(/"SH"|Noisettes|piquante/u);
    expect(view.fingerprint).toBe(before.fingerprint);
    expect((await sheet()).fingerprint).not.toBe(adminBefore.fingerprint);

    expect((await answer(guest, {}, LISE)).status).toBe(403);
    await ctx.asSub(LISE).get(at("allergy-options")).expect(403);
    await ctx
      .asSub(LISE)
      .delete(at(`guests/${guest}/allergies`))
      .expect(403);
  });
});

describe("une réponse est celle d'une personne", () => {
  it("réattribuer le billet l'annule aussitôt, même vers un homonyme ; corriger le nom la garde", async () => {
    await attribute(guest, { attendee: MARIE });
    await declared(guest);
    await attribute(guest, { attendee: { ...MARIE, name: "Maria Curie" }, samePerson: true });
    expect((await allergiesOf(guest))?.answer).toBe("declared");

    await attribute(guest, { attendee: { name: "Maria Curie", email: "autre@example.fr" } });
    expect(await allergiesOf(guest)).toEqual(UNANSWERED);
    await sweep().expect(200);
    expect(await kept()).toEqual([0, 0]);
  });

  /** Régression : une autre « Marie » sans adresse gardait la réponse de la première. */
  it("une autre personne du même nom, sans adresse, ne garde pas la réponse", async () => {
    const unknown = { name: "Marie", email: null };
    await attribute(guest, { attendee: unknown });
    await declared(guest);
    await attribute(guest, { attendee: unknown });
    expect((await allergiesOf(guest))?.answer).toBe("declared");
    await attribute(guest, { attendee: unknown, samePerson: false });
    expect(await allergiesOf(guest)).toEqual({ ...UNANSWERED });
  });

  it("un billet annulé disparaît de la fiche, et sa réponse de la base ; les autres restent", async () => {
    await declared(guest);
    await declared(other);
    await celebrate().expect(204);
    await cancelTicket(ctx, guest).expect(204);
    expect(await allergiesOf(guest)).toBeUndefined();
    expect((await sweep().expect(200)).body).toMatchObject({ allergies: 1, celebrations: 0 });
    expect(await kept()).toEqual([1, 1]);
    await cancelTicket(ctx, other).expect(204);
    expect((await sweep().expect(200)).body).toMatchObject({ allergies: 1, celebrations: 1 });
  });

  it("refuse : sans accord, sur un vieux texte, un allergène inconnu, sans repas", async () => {
    expect((await answer(guest, { consentGiven: false })).status).toBe(400);
    expect((await answer(guest, { consentVersion: "older" })).status).toBe(409);
    expect((await answer(guest, { choices: [{ kind: "entry", key: "unknown" }] })).status).toBe(
      400,
    );
    await ctx
      .asSub(ADMIN)
      .put(at("settings"))
      .send({ seatedCategoryIds: [event.ticketTypeId], servesMeal: false, guestDeadlineHours: 48 })
      .expect(204);
    const refused = await answer(guest);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: "seating.allergies.no_meal" });
    expect(await kept()).toEqual([0, 0]);
  });
});

describe("l'effacement", () => {
  it("à trente jours, pas avant ; refait, il ne trouve plus rien", async () => {
    await declared(guest);
    await celebrate().expect(204);
    await endedDaysAgo(29);
    await sweep().expect(200);
    expect(await kept()).toEqual([1, 1]);
    await endedDaysAgo(30);
    expect((await sweep().expect(200)).body).toEqual({
      subjects: 1,
      allergies: 1,
      celebrations: 1,
    });
    expect((await sweep().expect(200)).body).toEqual({
      subjects: 0,
      allergies: 0,
      celebrations: 0,
    });
  });

  it("un sujet inconnu s'efface ; un type que personne ne sert reste, et le passage le dit", async () => {
    await declared(guest);
    const row = await ctx.prisma.seatingGuestAllergies.findFirstOrThrow();
    const copy = { ...row, choices: [], note: "x" };
    await ctx.prisma.seatingGuestAllergies.createMany({
      data: [
        { ...copy, subjectId: "disparue" },
        { ...copy, subjectType: "bal_masque" },
      ],
    });
    const failed = await sweep().expect(500);
    expect(failed.body).toMatchObject({ code: "seating.service.sweep_incomplete" });
    const left = await ctx.prisma.seatingGuestAllergies.findMany();
    expect(left.map(({ subjectType }) => subjectType).sort()).toEqual([
      "bal_masque",
      "folie_event_session",
    ]);
  });

  it("n'obéit qu'à la machine", async () => {
    await ctx.http().post("/seating/admin/sweep").expect(401);
  });
});

describe("rien ne fuit", () => {
  it("ni le journal, ni le plan, ni la liste des inscrits, ni l'annuaire de l'agent", async () => {
    await declared(guest);
    await celebrate("40 ans").expect(204);
    await ctx
      .asSub(ADMIN)
      .delete(at(`guests/${guest}/allergies`))
      .expect(204);
    await ctx
      .asSub(ADMIN)
      .delete(at(`guests/${guest}/allergies`))
      .expect(204);
    await declared(guest);
    await ctx
      .asSub(LISE)
      .delete(at(`bookings/${dupont.ref}/celebration`))
      .expect(204);

    const facts = await ctx.prisma.activityEvent.findMany({
      where: {
        OR: [
          { type: { startsWith: "seating_guest_allergies." } },
          { type: { startsWith: "seating_celebration." } },
        ],
      },
      orderBy: { id: "asc" },
    });
    expect(facts.map(({ type }) => type)).toEqual([
      "seating_guest_allergies.recorded",
      "seating_celebration.recorded",
      "seating_guest_allergies.erased",
      "seating_guest_allergies.recorded",
      "seating_celebration.erased",
    ]);
    const leak = /"SH"|Noisettes|piquante|40 ans/u;
    const journal = JSON.stringify(
      await ctx.prisma.activityEvent.findMany(),
      (_key, value: unknown) => (typeof value === "bigint" ? String(value) : value),
    );
    expect(journal).not.toMatch(leak);
    expect(JSON.stringify(facts.map(({ payload }) => payload))).not.toContain(guest);
    for (const path of [
      planPath(event.sessionId),
      `/folie-event/admin/events/${event.id}/guests`,
    ]) {
      expect((await ctx.asSub(ADMIN).get(path).expect(200)).text).not.toMatch(leak);
    }
    const directory = await ctx.asSub(ADMIN).get("/admin/agent-reads").expect(200);
    const paths = jsonBody<AgentReadsView>(directory).reads.map(({ path }) => path);
    expect(paths).toContain("/seating/plans/:type/:id");
    expect(paths).not.toContain("/seating/plans/:type/:id/service-sheet");
  });

  it("le mur : une soirée d'une autre société n'existe pas, pour aucune de ces routes", async () => {
    const theirs = await readyEvent(ctx, isere, image);
    const lise = ctx.asSub(LISE);
    const celebration = { kind: "birthday", note: "", guestRef: null, surprise: false };
    const version = await consentVersion();
    await ctx.prisma.staffPermissionOverride.create({
      data: {
        staffUserId: (await ctx.prisma.staffUser.findFirstOrThrow({ where: { auth0Id: LISE } })).id,
        resource: "seating_allergies",
        action: "write",
        effect: "allow",
      },
    });
    const walled = (path: string) => at(path, theirs.sessionId);
    const none = {
      answer: "none",
      choices: [],
      note: "",
      consentGiven: true,
      consentVersion: version,
    };
    for (const answered of [
      await lise.get(walled("service-sheet")),
      await lise.get(walled("allergy-options")),
      await lise.put(walled(`guests/${guest}/allergies`)).send(none),
      await lise.delete(walled(`guests/${guest}/allergies`)),
      await lise.put(walled(`bookings/${dupont.ref}/celebration`)).send(celebration),
      await lise.delete(walled(`bookings/${dupont.ref}/celebration`)),
    ]) {
      expect(answered.status).toBe(404);
      expect(answered.body).toMatchObject({ code: "seating.subject.not_found" });
    }
  });
});
