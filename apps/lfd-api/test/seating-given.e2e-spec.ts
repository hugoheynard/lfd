/**
 * E2E d'**un billet donné, à table** (`plan-de-table.md`, § 11 ter ; `plan-e6.md`,
 * § 5), par les vraies routes : la place et les allergies du donneur ne passent
 * JAMAIS au receveur, ni au don, ni au report qui suit.
 */
import { AccessTokens } from "../src/folie-event/ticketing/keys/domain/access-tokens.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { ACCESS_HEADER, TICKETS, nextIp } from "./folie-event-registration-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import { READY, move, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import {
  ADMIN,
  booked,
  carry,
  gesture,
  openedPlan,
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

const PAUL = { name: "Paul Roy", email: "paul.roy@example.fr" };

let ctx: E2eContext;
let event: ReadyEvent;
let dupont: Booked;
let given: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  const { arcs } = await eventScene(ctx);
  event = await readyEvent(ctx, arcs, await poster(ctx, 978));
  await move(ctx, event.id, "publish", READY).expect(204);
  dupont = await booked(ctx, event, "Dupont", 2);
  given = dupont.tickets[0] ?? "";
  // Les deux assis à la table 3 ; celui qui sera donné a déclaré les noisettes.
  const opened = await openedPlan(ctx, event, [table(3, 6)]);
  await serveMeal(ctx, event);
  await gesture(ctx, event.sessionId, "placements", {
    bookingRefs: [dupont.ref],
    tableIds: [tableId(opened, 3)],
    sectionNumber: null,
  }).expect(204);
  await declares(event.sessionId, given, "SH");
});

const tokens = () => ctx.app.get(AccessTokens, { strict: false });

const declares = (sessionId: string, ticketId: string, allergen: string) =>
  ctx
    .asSub(ADMIN)
    .put(`${planPath(sessionId)}/guests/${ticketId}/allergies`)
    .send({
      answer: "declared",
      choices: [{ kind: "entry", key: allergen }],
      note: "",
      consentGiven: true,
      consentVersion: "draft-1",
    })
    .expect(204);

/** Dupont donne son billet à Paul, qui l'accepte ; rend le billet neuf. */
async function givenToPaul(): Promise<{ readonly ref: string; readonly ticketId: string }> {
  const from = tokens().issue({ kind: "registration", id: dupont.ref.split(":")[1] ?? "" });
  await ctx
    .http()
    .post(`${TICKETS}/${given}/transfer`)
    .set("x-lfc-client-ip", nextIp())
    .set(ACCESS_HEADER, from)
    .send(PAUL)
    .expect(204);
  const { id } = await ctx.prisma.folieEventTicketTransfer.findFirstOrThrow({
    where: { ticketId: given },
  });
  await ctx
    .http()
    .post("/folie-event/public/transfers/accept")
    .set("x-lfc-client-ip", nextIp())
    .set(ACCESS_HEADER, tokens().issue({ kind: "transfer", id }))
    .expect(204);
  return { ref: `transfer:${id}`, ticketId: await reissueOf(given) };
}

async function reissueOf(ticketId: string): Promise<string> {
  const { id } = await ctx.prisma.folieEventTicket.findFirstOrThrow({
    where: { reissuedFrom: ticketId },
  });
  return id;
}

const sweep = () =>
  ctx
    .http()
    .post("/seating/admin/sweep")
    .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
    .expect(200);

const answers = async () =>
  (await ctx.prisma.seatingGuestAllergies.findMany()).map(({ guestRef, choices }) => [
    guestRef,
    JSON.stringify(choices).match(/"key": ?"(\w+)"/u)?.[1],
  ]);

const sheet = async (sessionId: string) =>
  (
    await ctx
      .asSub(ADMIN)
      .get(`${planPath(sessionId)}/service-sheet`)
      .expect(200)
  ).text;

describe("un billet donné", () => {
  it("🔴 le receveur est une réservation à part, sans place ni réponse ; celle du donneur s'efface", async () => {
    const paul = await givenToPaul();
    const plan = await planOf(ctx, event.sessionId);
    expect(plan.bookings.find(({ ref }) => ref === paul.ref)).toMatchObject({
      name: PAUL.name,
      guests: [{ ref: paul.ticketId, seat: null }],
    });
    expect(plan.bookings.find(({ ref }) => ref === dupont.ref)?.guests).toHaveLength(1);
    expect(Object.keys(seatsIn(plan))).toEqual([dupont.tickets[1]]);
    expect(await sheet(event.sessionId)).not.toMatch(/Noisettes|"SH"/u);

    await sweep();
    expect(await answers()).toEqual([]);
  });

  it("🔴 puis reporté : les réponses du receveur suivent, jamais celles du donneur", async () => {
    const paul = await givenToPaul();
    await declares(event.sessionId, paul.ticketId, "AM");
    const next = await rescheduled(ctx, event);
    await carry(ctx, next, event.sessionId).expect(204);

    expect(await sheet(next)).not.toMatch(/Noisettes|"SH"/u);
    await sweep();
    expect(await answers()).toEqual([[await reissueOf(paul.ticketId), "AM"]]);
    const plan = await planOf(ctx, next);
    expect(plan.bookings.map(({ ref }) => ref).sort()).toEqual([dupont.ref, paul.ref].sort());
    expect(plan.seatedCount).toBe(1);
  });

  it("reporté sans que le receveur ait répondu : il reste sans réponse", async () => {
    await givenToPaul();
    const next = await rescheduled(ctx, event);
    await carry(ctx, next, event.sessionId).expect(204);
    await sweep();
    expect(await answers()).toEqual([]);
    expect(await sheet(next)).not.toMatch(/Noisettes|"SH"/u);
  });
});
