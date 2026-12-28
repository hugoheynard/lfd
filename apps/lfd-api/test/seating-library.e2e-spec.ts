/**
 * E2E de la **bibliothèque de tables**, des numéros libres, de la découpe et des
 * places désactivées (`plan-de-table.md`, § 10), sur le vrai Postgres.
 */
import type {
  SeatingRoomView,
  SeatingSetupView,
  SeatingTableModelView,
} from "@lfd/backoffice-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { eventScene, poster } from "./folie-event-scene.js";
import { READY, move, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import {
  ADMIN,
  booked,
  drawRoom,
  gesture,
  hireLise,
  laidRoom,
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

const MODELS = "/seating/table-models";
const BANQUET = {
  name: "Banquet",
  stock: 12,
  shape: "rectangle",
  widthCm: 240,
  lengthCm: 80,
  seats: 8,
  arrangement: "facing",
} as const;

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
  const image = await poster(ctx, 963);
  mine = await readyEvent(ctx, arcs, image);
  other = await readyEvent(ctx, isere, image);
  await move(ctx, mine.id, "publish", READY).expect(204);
});

const add = (venueId: string, sub = ADMIN, intent = freshIntent()) =>
  ctx
    .asSub(sub)
    .post(MODELS)
    .set(INTENT_KEY, intent)
    .send({ place: { type: "folie_event_venue", id: venueId }, ...BANQUET });

const list = (venueId: string, sub = ADMIN) =>
  ctx.asSub(sub).get(MODELS).query({ placeType: "folie_event_venue", placeId: venueId });

const send = (name: string, body: object) => gesture(ctx, mine.sessionId, name, body);

describe("la bibliothèque d'un lieu", () => {
  it("un modèle s'ajoute une fois, se corrige, s'archive et revient", async () => {
    const venue = await venueOf(ctx, mine);
    const intent = freshIntent();
    const { id } = jsonBody<{ id: string }>(await add(venue, LISE, intent).expect(201));
    await add(venue, LISE, intent).expect(201);
    const lise = ctx.asSub(LISE);
    await lise
      .put(`${MODELS}/${id}`)
      .send({ ...BANQUET, seats: 10, version: 1 })
      .expect(204);
    const stale = await lise
      .put(`${MODELS}/${id}`)
      .send({ ...BANQUET, version: 1 })
      .expect(409);
    expect(stale.body).toMatchObject({ code: "seating.version.stale" });
    await lise.post(`${MODELS}/${id}/archive`).send({ version: 2 }).expect(204);
    expect(jsonBody<SeatingTableModelView[]>(await list(venue).expect(200))).toEqual([
      expect.objectContaining({ id, seats: 10, stock: 12, archived: true, version: 3 }),
    ]);
    await lise.post(`${MODELS}/${id}/restore`).send({ version: 3 }).expect(204);

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: id },
      orderBy: { id: "asc" },
    });
    expect(facts.map(({ type }) => type)).toEqual([
      "seating_table_model.added",
      "seating_table_model.corrected",
      "seating_table_model.archived",
      "seating_table_model.restored",
    ]);
    expect(JSON.stringify(facts.map(({ payload }) => payload))).not.toContain("Banquet");
  });

  it("celle d'une autre société répond comme si elle n'existait pas", async () => {
    const there = await venueOf(ctx, other);
    const { id } = jsonBody<{ id: string }>(await add(there).expect(201));
    await list(there, LISE).expect(404);
    await add(there, LISE).expect(404);
    const lise = ctx.asSub(LISE);
    const corrected = await lise
      .put(`${MODELS}/${id}`)
      .send({ ...BANQUET, seats: 2, version: 1 })
      .expect(404);
    expect(corrected.body).toMatchObject({ code: "seating.table_model.not_found" });
    await lise.post(`${MODELS}/${id}/archive`).send({ version: 1 }).expect(404);
    expect(jsonBody<SeatingTableModelView[]>(await list(there).expect(200))).toEqual([
      expect.objectContaining({ seats: 8, archived: false, version: 1 }),
    ]);
  });
});

describe("une grande table pour plusieurs groupes", () => {
  const cut = {
    ...table(410, 8),
    xCm: 300,
    yCm: 300,
    shape: "rectangle" as const,
    widthCm: 240,
    lengthCm: 80,
    arrangement: "facing" as const,
    sections: [
      [1, 8],
      [2, 3, 6, 7],
      [4, 5],
    ],
  };

  it("chacun dans sa partie, et ensemble même sans numéros qui se suivent", async () => {
    const four = await booked(ctx, mine, "Dupont", 4);
    const two = await booked(ctx, mine, "Martin", 2);
    const opened = await openedPlan(ctx, mine, [cut]);
    expect(opened.tables[0]).toMatchObject({ number: 410, sections: cut.sections });
    const tableIds = [tableId(opened, 410)];

    const crowded = await send("placements", {
      bookingRefs: [four.ref],
      tableIds,
      sectionNumber: 1,
    }).expect(409);
    expect(crowded.body).toMatchObject({
      message: "Il manque 2 places dans la partie A, à la table 410.",
    });
    await send("placements", { bookingRefs: [four.ref], tableIds, sectionNumber: null }).expect(
      204,
    );
    await send("placements", { bookingRefs: [two.ref], tableIds, sectionNumber: 3 }).expect(204);
    const seats = seatsIn(await planOf(ctx, mine.sessionId));
    expect(four.tickets.map((ref) => seats[ref]).sort()).toEqual([
      "410#2",
      "410#3",
      "410#6",
      "410#7",
    ]);
    expect(two.tickets.map((ref) => seats[ref]).sort()).toEqual(["410#4", "410#5"]);

    await send("placements", { bookingRefs: [two.ref], tableIds, sectionNumber: 4 }).expect(400);
  });

  it("une place désactivée ne se prend pas, ne compte pas, et ne chasse personne", async () => {
    const two = await booked(ctx, mine, "Dupont", 2);
    const opened = await openedPlan(ctx, mine, [table(7, 4)]);
    const id = tableId(opened, 7);
    const change = (closedSeats: readonly number[]) =>
      ctx
        .asSub(ADMIN)
        .put(`${planPath(mine.sessionId)}/tables/${id}`)
        .send({ ...table(7, 4), closedSeats });
    await change([1, 2]).expect(204);
    expect(await planOf(ctx, mine.sessionId)).toMatchObject({ capacity: 2 });

    await send("placements", {
      bookingRefs: [two.ref],
      tableIds: [id],
      sectionNumber: null,
    }).expect(204);
    expect(Object.values(seatsIn(await planOf(ctx, mine.sessionId))).sort()).toEqual([
      "7#3",
      "7#4",
    ]);
    const [first = ""] = two.tickets;
    const closed = await send("guest-moves", {
      guestRef: first,
      tableId: id,
      seatNumber: 1,
    }).expect(409);
    expect(closed.body).toMatchObject({ code: "seating.seat.closed" });
    const occupied = await change([3]).expect(409);
    expect(occupied.body).toMatchObject({ code: "seating.table.occupied" });
  });

  it("une mise en place garde numéros, découpe et places désactivées", async () => {
    const drawing = [{ ...cut, number: 1_204, closedSeats: [8], modelId: "m_1" }];
    const { roomId, setupId } = await laidRoom(ctx, await venueOf(ctx, mine), drawing);
    const setup = jsonBody<SeatingSetupView>(
      await ctx
        .asSub(ADMIN)
        .get(`/seating/setups/${setupId ?? ""}`)
        .expect(200),
    );
    expect(setup.tables).toEqual(drawing);
    const room = jsonBody<SeatingRoomView>(
      await ctx.asSub(ADMIN).get(`${ROOMS}/${roomId}`).expect(200),
    );
    expect(room.setups).toEqual([{ id: setupId, name: "Dîner assis", tables: drawing }]);
  });
});

describe("portes, cloisons et bar d'un espace", () => {
  it("se dessinent, puis se copient dans le plan de la soirée ; une porte sans sa cloison, refusée", async () => {
    const doors = [
      {
        name: "Entrée",
        wall: "bottom",
        atCm: 1_900,
        widthCm: 180,
        flipped: false,
        emergency: false,
      },
      { name: "Office", wall: 3, atCm: 200, widthCm: 90, flipped: true, emergency: true },
    ];
    const partitions = [{ number: 3, startXCm: 0, startYCm: 500, endXCm: 400, endYCm: 500 }];
    const bar = { number: 1, kind: "bar", name: "Bar", xCm: 1_000, yCm: 100, rotationDeg: 90 };
    const blocks = [
      {
        ...bar,
        widthCm: 300,
        lengthCm: 70,
        leftArm: null,
        rightArm: { lengthCm: 200, angleDeg: 120, radiusCm: 40 },
        texture: "dots",
        outline: [],
      },
      {
        ...bar,
        number: 2,
        kind: "closed",
        widthCm: 200,
        lengthCm: 200,
        leftArm: null,
        rightArm: null,
        texture: "grid",
        outline: [
          { xCm: -100, yCm: 100, inXCm: 0, inYCm: 0, outXCm: 0, outYCm: -100 },
          { xCm: 100, yCm: -100, inXCm: -100, inYCm: 0, outXCm: 0, outYCm: 0 },
          { xCm: 100, yCm: 100, inXCm: 0, inYCm: 0, outXCm: 0, outYCm: 0 },
        ],
      },
    ];
    const drawn = await drawRoom(ctx, await venueOf(ctx, mine)).expect(201);
    const path = `${ROOMS}/${jsonBody<{ id: string }>(drawn).id}`;
    const { name, maxAttendance, widthCm, lengthCm, version } = jsonBody<SeatingRoomView>(
      await ctx.asSub(ADMIN).get(path).expect(200),
    );
    const drawing = { name, maxAttendance, widthCm, lengthCm, version };
    await ctx
      .asSub(ADMIN)
      .put(path)
      .send({ ...drawing, doors, partitions, blocks })
      .expect(204);
    const refused = await ctx
      .asSub(ADMIN)
      .put(path)
      .send({ ...drawing, version: version + 1, partitions: [], blocks, doors })
      .expect(400);
    expect(refused.body).toMatchObject({ code: "seating.door.invalid" });

    await ctx
      .asSub(ADMIN)
      .post(planPath(mine.sessionId))
      .set(INTENT_KEY, freshIntent())
      .send({
        roomId: jsonBody<{ id: string }>(drawn).id,
        setupId: null,
        widthCm: 0,
        lengthCm: 0,
        seatedCategoryIds: [mine.ticketTypeId],
      })
      .expect(204);
    expect(await planOf(ctx, mine.sessionId)).toMatchObject({
      spaces: [{ name: "Grande salle", doors, partitions, blocks }],
    });
  });
});
