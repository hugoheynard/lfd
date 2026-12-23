/**
 * E2E du **mur du plan de table** (`plan-de-table.md`, § 9 et § 11) : hors de
 * ses sociétés, une salle ou une soirée répond comme si elle n'existait pas ;
 * et sans le droit `seating_plans`, rien ne s'ouvre.
 */
import type { SeatingPlanLookupView, SeatingRoomView } from "@lfd/backoffice-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import { READY, move, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import {
  ADMIN,
  booked,
  drawRoom,
  hireLise,
  LISE,
  openedPlan,
  planOf,
  planPath,
  ROOMS,
  seatsIn,
  table,
  tableId,
  venueOf,
} from "./seating-scene.js";

let ctx: E2eContext;
let mine: ReadyEvent;
let other: ReadyEvent;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  const { arcs, isere } = await eventScene(ctx);
  await hireLise(ctx, [arcs]);
  const image = await poster(ctx, 961);
  mine = await readyEvent(ctx, arcs, image);
  other = await readyEvent(ctx, isere, image);
  await move(ctx, other.id, "publish", READY).expect(204);
});

const rooms = (venueId: string, sub: string, placeType = "folie_event_venue") =>
  ctx.asSub(sub).get(ROOMS).query({ placeType, placeId: venueId });

describe("le mur du plan de table", () => {
  it("Lise dessine et lit les salles de son lieu, pas celles d'une autre société", async () => {
    const [here, there] = [await venueOf(ctx, mine), await venueOf(ctx, other)];
    await drawRoom(ctx, here, [table(1, 4)], LISE).expect(201);
    expect(jsonBody<SeatingRoomView[]>(await rooms(here, LISE).expect(200))).toHaveLength(1);

    await drawRoom(ctx, there, [], LISE).expect(404);
    const walled = await rooms(there, LISE).expect(404);
    const unknown = await rooms("inconnu", LISE).expect(404);
    const unserved = await rooms(here, LISE, "chalet").expect(404);
    const answer = { code: "seating.place.not_found" };
    expect([walled.body, unknown.body, unserved.body]).toEqual([
      expect.objectContaining(answer),
      expect.objectContaining(answer),
      expect.objectContaining(answer),
    ]);
  });

  it("une salle lue, corrigée ou archivée par son id passe le mur de SON lieu", async () => {
    const drawn = await drawRoom(ctx, await venueOf(ctx, other), [table(1, 4)]).expect(201);
    const { id } = jsonBody<{ id: string }>(drawn);
    const lise = ctx.asSub(LISE);
    const walled = await lise.get(`${ROOMS}/${id}`).expect(404);
    const unknown = await lise.get(`${ROOMS}/inconnue`).expect(404);
    expect(walled.body).toMatchObject({ code: "seating.room.not_found" });
    expect(unknown.body).toMatchObject({ code: "seating.room.not_found" });
    const drawing = {
      version: 1,
      name: "Prise",
      maxAttendance: null,
      doors: [],
      partitions: [],
      blocks: [],
      widthCm: 500,
      lengthCm: 500,
      tables: [],
    };
    await lise.put(`${ROOMS}/${id}`).send(drawing).expect(404);
    await lise.post(`${ROOMS}/${id}/archive`).send({ version: 1 }).expect(404);
    const kept = await ctx.asSub(ADMIN).get(`${ROOMS}/${id}`).expect(200);
    expect(kept.body).toMatchObject({ name: "Grande salle", archived: false, version: 1 });
  });

  it("un plan d'une autre société : lire, ouvrir et placer répondent la même absence", async () => {
    const guests = await booked(ctx, other, "Dupont", 1);
    const plan = await openedPlan(ctx, other, [table(1, 4)]);
    const lise = ctx.asSub(LISE);
    const opening = { roomId: null, widthCm: 500, lengthCm: 500, seatedCategoryIds: [] };
    const placing = {
      bookingRefs: [guests.ref],
      tableIds: [tableId(plan, 1)],
      sectionNumber: null,
    };
    const answers = [
      await lise.get(planPath(other.sessionId)).expect(404),
      await lise
        .post(planPath(other.sessionId))
        .set(INTENT_KEY, freshIntent())
        .send(opening)
        .expect(404),
      await lise
        .post(`${planPath(other.sessionId)}/placements`)
        .send(placing)
        .expect(404),
      await lise.get(planPath("inconnue")).expect(404),
      await lise.get(`/seating/plans/bal_masque/${mine.sessionId}`).expect(404),
    ];
    for (const { body } of answers) {
      expect(body).toMatchObject({ code: "seating.subject.not_found" });
    }
    expect(seatsIn(await planOf(ctx, other.sessionId))).toEqual({});
  });

  it("la salle d'un autre lieu ne s'applique pas à ma soirée", async () => {
    const drawn = await drawRoom(ctx, await venueOf(ctx, other), [table(1, 4)]).expect(201);
    const roomId = jsonBody<{ id: string }>(drawn).id;
    const opening = { roomId, widthCm: 500, lengthCm: 500, seatedCategoryIds: [] };
    const refused = await ctx
      .asSub(ADMIN)
      .post(planPath(mine.sessionId))
      .set(INTENT_KEY, freshIntent())
      .send(opening)
      .expect(404);
    expect(refused.body).toMatchObject({ code: "seating.room.not_found" });
  });

  it("une soirée sans plan le dit, avec ses tarifs ; sans le droit, rien ne s'ouvre", async () => {
    const lookup = jsonBody<SeatingPlanLookupView>(
      await ctx.asSub(LISE).get(planPath(mine.sessionId)).expect(200),
    );
    expect(lookup).toMatchObject({
      place: { type: "folie_event_venue", id: await venueOf(ctx, mine) },
      categories: [{ id: mine.ticketTypeId, name: "Entrée libre" }],
      plan: null,
    });
    expect(lookup.label).toMatch(/^Années 80, le \d{2}\/\d{2}\/\d{4} à 22:00$/u);
    await ctx.asSub(MARIE_SUB).get(planPath(mine.sessionId)).expect(403);
  });
});
