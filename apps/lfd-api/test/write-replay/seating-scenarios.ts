import { jsonBody, type E2eContext } from "../e2e-harness.js";
import { eventScene, poster } from "../folie-event-scene.js";
import { READY, move, readyEvent, type ReadyEvent } from "../folie-event-seats-scene.js";
import {
  booked,
  drawRoom,
  laidRoom,
  openedPlan,
  planPath,
  rescheduled,
  ROOMS,
  table,
  venueOf,
} from "../seating-scene.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

/** Le plan de table, sur une soirée de Folie Event, sa première application. */
async function evening(ctx: E2eContext, image: number): Promise<ReadyEvent> {
  const { arcs } = await eventScene(ctx);
  const event = await readyEvent(ctx, arcs, await poster(ctx, image));
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

export const SEATING_SCENARIOS: ScenarioSet = {
  [routeKey("seating/room/http/seating-rooms.controller.ts", "draw")]: async ({ ctx }) => ({
    sub: STAFF,
    path: ROOMS,
    body: {
      place: { type: "folie_event_venue", id: await venueOf(ctx, await evening(ctx, 971)) },
      name: "Grande salle",
      maxAttendance: 120,
      doors: [],
      partitions: [],
      blocks: [],
      widthCm: 2_000,
      lengthCm: 1_000,
    },
  }),
  [routeKey("seating/setup/http/seating-room-setups.controller.ts", "draw")]: async ({ ctx }) => {
    const drawn = await drawRoom(ctx, await venueOf(ctx, await evening(ctx, 982))).expect(201);
    return {
      sub: STAFF,
      path: `${ROOMS}/${jsonBody<{ id: string }>(drawn).id}/setups`,
      body: { name: "Cabaret", tables: [table(1, 8)] },
    };
  },
  [routeKey("seating/table-model/http/seating-table-models.controller.ts", "add")]: async ({
    ctx,
  }) => ({
    sub: STAFF,
    path: "/seating/table-models",
    body: {
      place: { type: "folie_event_venue", id: await venueOf(ctx, await evening(ctx, 978)) },
      name: "Banquet",
      stock: 12,
      shape: "rectangle",
      widthCm: 240,
      lengthCm: 80,
      seats: 8,
      arrangement: "facing",
    },
  }),
  [routeKey("seating/plan/http/seating-plans.controller.ts", "open")]: async ({ ctx }) => {
    const event = await evening(ctx, 972);
    return {
      sub: STAFF,
      path: planPath(event.sessionId),
      body: {
        roomId: null,
        setupId: null,
        widthCm: 1_000,
        lengthCm: 1_000,
        seatedCategoryIds: [event.ticketTypeId],
      },
    };
  },
  [routeKey("seating/plan/http/seating-plans.controller.ts", "carry")]: async ({ ctx }) => {
    const event = await evening(ctx, 977);
    await booked(ctx, event, "Dupont", 2);
    await openedPlan(ctx, event, [table(1, 8)]);
    return {
      sub: STAFF,
      path: `${planPath(await rescheduled(ctx, event))}/carry`,
      body: { source: { type: "folie_event_session", id: event.sessionId } },
    };
  },
  [routeKey("seating/plan/http/seating-plans.controller.ts", "addTable")]: async ({ ctx }) => {
    const event = await evening(ctx, 973);
    await openedPlan(ctx, event, []);
    return { sub: STAFF, path: `${planPath(event.sessionId)}/tables`, body: table(1, 8) };
  },
  [routeKey("seating/plan/http/seating-placements.controller.ts", "formParty")]: async ({
    ctx,
  }) => {
    const event = await evening(ctx, 974);
    const dupont = await booked(ctx, event, "Dupont", 2);
    const martin = await booked(ctx, event, "Martin", 1);
    await openedPlan(ctx, event, []);
    return {
      sub: STAFF,
      path: `${planPath(event.sessionId)}/parties`,
      body: { bookingRefs: [dupont.ref, martin.ref] },
    };
  },
  [routeKey("seating/plan/http/seating-spaces.controller.ts", "add")]: async ({ ctx }) => {
    const event = await evening(ctx, 979);
    await openedPlan(ctx, event, []);
    const laid = await laidRoom(ctx, await venueOf(ctx, event), [table(1, 8)]);
    return {
      sub: STAFF,
      path: `${planPath(event.sessionId)}/spaces`,
      body: { ...laid, xCm: 2_000, yCm: 0 },
    };
  },
};
