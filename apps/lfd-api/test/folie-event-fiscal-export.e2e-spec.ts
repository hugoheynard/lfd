/**
 * **Folie Event — l'export fiscal** (`plan-e5.md`, § 6.5 et q12, lot E5.5),
 * sur le vrai Postgres : une ligne par vente d'origine, toutes origines ; un
 * billet reporté compte une fois, à la date de sa vente, complété de sa séance
 * finale ; le droit `folie_event_fiscal` et le mur entre sociétés.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import { CSV_BOM } from "../src/platform/csv/csv-cells.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { offerBody, offered, recipient } from "./folie-event-guests-scene.js";
import { linkAccount, paying, sellingEvent, settled } from "./folie-event-purchases-scene.js";
import { MARIE_SUB, eventScene, poster } from "./folie-event-scene.js";
import { EVENTS, PARTY_DAY, move, read, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const clock = new FixedClock(new Date());
let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fe_fx"),
    ],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  ({ arcs } = await eventScene(ctx));
  image = await poster(ctx, 943);
  await linkAccount(ctx, arcs);
});

const admin = () => ctx.asSub("staff-e2e");
const EXPORT = "/folie-event/admin/fiscal-export";

/** Le jour de Paris où les billets du test sont émis. */
const today = () => instantToLocal(clock.now()).day;

async function exported(from: string, to: string): Promise<readonly (readonly string[])[]> {
  const response = await admin()
    .get(EXPORT)
    .query({ legalEntityId: arcs, from, to })
    .expect(200)
    .expect("Content-Type", /text\/csv/u);
  const text = response.text.slice(CSV_BOM.length);
  return text
    .split("\r\n")
    .filter((line) => line !== "")
    .slice(1)
    .map((line) => line.split(";"));
}

async function reschedule(event: ReadyEvent): Promise<void> {
  await move(ctx, event.id, "pause", (await read(ctx, event.id)).version).expect(204);
  const view = await read(ctx, event.id);
  await admin()
    .post(`${EVENTS}/${event.id}/sessions/${event.sessionId}/reschedule`)
    .send({
      version: view.version,
      session: {
        day: addDays(PARTY_DAY, 7),
        startTime: "21:00",
        durationMinutes: 240,
        doorsMinutesBefore: 30,
        capacity: 10,
      },
      venueId: view.venue?.id ?? null,
    })
    .expect(204);
}

const ORIGIN_SESSION = 2;
const FINAL_SESSION = 3;
const MENTION = 6;
const PURCHASE = 10;
const TICKET_STATE = 12;
const REFUND = 13;

describe("Folie Events — l'export fiscal", () => {
  it("un billet reporté compte une fois, à la date de sa vente, avec sa séance finale", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    await offered(ctx, event.id, offerBody(event, [recipient("lea@example.fr")]));
    const buyer = await paying(ctx, event, 2);
    await settled(ctx, buyer);

    await reschedule(event);

    const rows = await exported(today(), today());
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row[MENTION]).sort()).toEqual(['"Offert"', '"Payant"', '"Payant"']);
    for (const row of rows) {
      expect(row[FINAL_SESSION]).not.toBe(row[ORIGIN_SESSION]);
      expect(row[TICKET_STATE]).toBe('"Valide"');
    }
    expect(rows.filter((row) => row[PURCHASE] === `"${buyer.purchaseId}"`)).toHaveLength(2);
    expect(await exported(addDays(today(), -30), addDays(today(), -1))).toEqual([]);
  });

  it("un billet remboursé dit son état et le montant décidé", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paying(ctx, event, 1);
    await settled(ctx, buyer);
    const [ticket] = await ctx.prisma.folieEventTicket.findMany({
      where: { purchaseId: buyer.purchaseId },
    });
    await admin()
      .post(`/folie-event/admin/purchases/${buyer.purchaseId}/refunds`)
      .set(INTENT_KEY, freshIntent())
      .send({ ticketIds: [ticket?.id] })
      .expect(204);

    const [row] = await exported(today(), today());
    expect(row?.[TICKET_STATE]).toBe('"Remboursé"');
    expect(row?.[REFUND]).not.toBe("");
  });

  it("le droit à part, le mur des sociétés, et des filtres stricts", async () => {
    const period = { from: today(), to: today() };
    await ctx
      .asSub(MARIE_SUB)
      .get(EXPORT)
      .query({ legalEntityId: arcs, ...period })
      .expect(403);
    await admin()
      .get(EXPORT)
      .query({ legalEntityId: "inconnue", ...period })
      .expect(404);
    await admin()
      .get(EXPORT)
      .query({ legalEntityId: arcs, from: today(), to: addDays(today(), -1) })
      .expect(400);
    await admin()
      .get(EXPORT)
      .query({ legalEntityId: arcs, ...period, eventId: "x" })
      .expect(400);
  });
});
