/**
 * E2E des **mises en place d'un espace** (`plan-mises-en-place.md`), sur le vrai Postgres :
 * leur vie, leur lien avec le sol de l'espace, leur copie dans une soirée, et le mur.
 */
import type { SeatingRoomView, SeatingSetupView } from "@lfd/backoffice-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import { READY, move, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import {
  ADMIN,
  booked,
  drawRoom,
  drawSetup,
  gesture,
  hireLise,
  laidRoom,
  LISE,
  openedPlan,
  planOf,
  planPath,
  ROOMS,
  table,
  tableId,
  venueOf,
} from "./seating-scene.js";

const SETUPS = "/seating/setups";
const DINNER = [table(1, 8), table(2, 8)];
const CABARET = [table(1, 4), table(9, 2)];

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
  const image = await poster(ctx, 983);
  mine = await readyEvent(ctx, arcs, image);
  other = await readyEvent(ctx, isere, image);
  await move(ctx, mine.id, "publish", READY).expect(204);
});

const idOf = (response: Parameters<typeof jsonBody>[0]) => jsonBody<{ id: string }>(response).id;
const roomOf = async (event: ReadyEvent) =>
  idOf(await drawRoom(ctx, await venueOf(ctx, event)).expect(201));
const cabaretOf = async (roomId: string) =>
  idOf(await drawSetup(ctx, roomId, "Cabaret", CABARET).expect(201));

const readSetup = async (id: string) =>
  jsonBody<SeatingSetupView>(await ctx.asSub(LISE).get(`${SETUPS}/${id}`).expect(200));
const readRoom = async (id: string) =>
  jsonBody<SeatingRoomView>(await ctx.asSub(LISE).get(`${ROOMS}/${id}`).expect(200));
const correct = (id: string, sent: object, sub = LISE) =>
  ctx.asSub(sub).put(`${SETUPS}/${id}`).send(sent);
const pass = (id: string, step: "archive" | "restore", version: number, sub = LISE) =>
  ctx.asSub(sub).post(`${SETUPS}/${id}/${step}`).send({ version });

/** Corrige l'espace : sa largeur seulement. */
async function resize(roomId: string, widthCm: number) {
  const { name, maxAttendance, lengthCm, doors, partitions, blocks, version } =
    await readRoom(roomId);
  return ctx
    .asSub(LISE)
    .put(`${ROOMS}/${roomId}`)
    .send({ name, maxAttendance, widthCm, lengthCm, doors, partitions, blocks, version });
}

const open = (setup: { readonly roomId: string | null; readonly setupId: string | null }) =>
  ctx
    .asSub(ADMIN)
    .post(planPath(mine.sessionId))
    .set(INTENT_KEY, freshIntent())
    .send({ ...setup, widthCm: 500, lengthCm: 500, seatedCategoryIds: [mine.ticketTypeId] });

const layOut = (number: number, setupId: string | null, sub = LISE, event = mine) =>
  ctx
    .asSub(sub)
    .put(`${planPath(event.sessionId)}/spaces/${String(number)}/setup`)
    .send({ setupId });

const numbers = async () =>
  (await planOf(ctx, mine.sessionId)).tables.map(({ number, seats }) => [number, seats]);

describe("la vie d'une mise en place", () => {
  it("se dessine une fois, se corrige, s'archive et revient ; l'espace montre celles en service", async () => {
    const roomId = await roomOf(mine);
    const intent = freshIntent();
    const draw = () =>
      ctx
        .asSub(LISE)
        .post(`${ROOMS}/${roomId}/setups`)
        .set(INTENT_KEY, intent)
        .send({ name: "Cabaret", tables: CABARET });
    const id = idOf(await draw().expect(201));
    expect(idOf(await draw().expect(201))).toBe(id);
    expect(await readSetup(id)).toEqual({
      id,
      roomId,
      name: "Cabaret",
      tables: CABARET,
      archived: false,
      version: 1,
    });

    await correct(id, { name: "Banquet", tables: DINNER, version: 1 }).expect(204);
    const stale = await correct(id, { name: "Autre", tables: [], version: 1 }).expect(409);
    expect(stale.body).toMatchObject({ code: "seating.version.stale" });
    expect((await readRoom(roomId)).setups).toEqual([{ id, name: "Banquet", tables: DINNER }]);

    await pass(id, "archive", 2).expect(204);
    expect((await readRoom(roomId)).setups).toEqual([]);
    const listed = await ctx.asSub(LISE).get(`${ROOMS}/${roomId}/setups`).expect(200);
    expect(listed.body).toMatchObject([{ id, archived: true, version: 3 }]);
    await pass(id, "restore", 3).expect(204);

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: id },
      orderBy: { id: "asc" },
    });
    expect(facts.map(({ type }) => type)).toEqual([
      "seating_setup.drawn",
      "seating_setup.corrected",
      "seating_setup.archived",
      "seating_setup.restored",
    ]);
    expect(facts[0]?.payload).toMatchObject({ roomId, tableCount: 2, seatCount: 6 });
    expect(JSON.stringify(facts.map(({ payload }) => payload))).not.toMatch(/Cabaret|Banquet/u);
  });

  it("un nom déjà en service dans l'espace se refuse ; ailleurs, ou archivé, il est libre", async () => {
    const roomId = await roomOf(mine);
    const first = await cabaretOf(roomId);
    const taken = { code: "seating.setup.name_taken" };
    expect((await drawSetup(ctx, roomId, " Cabaret ", []).expect(409)).body).toMatchObject(taken);
    await cabaretOf(await roomOf(mine));

    const dinner = idOf(await drawSetup(ctx, roomId, "Dîner assis", DINNER).expect(201));
    const renamed = await correct(dinner, { name: "Cabaret", tables: DINNER, version: 1 });
    expect(renamed.status).toBe(409);
    expect(renamed.body).toMatchObject(taken);

    await pass(first, "archive", 1).expect(204);
    await cabaretOf(roomId);
    expect((await pass(first, "restore", 2).expect(409)).body).toMatchObject(taken);
  });

  it("deux dessins du même nom en même temps : un seul passe, l'autre lit pourquoi", async () => {
    const roomId = await roomOf(mine);
    const both = await Promise.all([
      drawSetup(ctx, roomId, "Cabaret", CABARET),
      drawSetup(ctx, roomId, "Cabaret", DINNER),
    ]);
    expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await readRoom(roomId)).setups).toHaveLength(1);
  });
});

describe("l'espace et ses mises en place", () => {
  it("un espace rétréci se refuse en nommant celle à corriger, et rien ne bouge", async () => {
    const roomId = await roomOf(mine);
    await cabaretOf(roomId);
    await drawSetup(ctx, roomId, "Dîner assis", DINNER).expect(201);
    const refused = await resize(roomId, 1_000);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: "seating.setup.left_outside" });
    const { message } = jsonBody<{ message: string }>(refused);
    expect(message).toContain("« Cabaret »");
    expect(message).not.toContain("Dîner assis");
    expect(await readRoom(roomId)).toMatchObject({ widthCm: 2_000, version: 1 });
  });

  it("archivée puis hors du sol, elle se corrige avant de revenir en service", async () => {
    const roomId = await roomOf(mine);
    const id = await cabaretOf(roomId);
    await pass(id, "archive", 1).expect(204);
    expect((await resize(roomId, 1_000)).status).toBe(204);
    expect((await readSetup(id)).tables).toEqual(CABARET);
    const outside = await pass(id, "restore", 2).expect(409);
    expect(outside.body).toMatchObject({ code: "seating.setup.outside_room" });
    await correct(id, { name: "Cabaret", tables: [table(1, 4)], version: 2 }).expect(204);
    await pass(id, "restore", 3).expect(204);
    expect((await readRoom(roomId)).setups).toMatchObject([{ id, tables: [{ number: 1 }] }]);
  });

  it("une table hors du sol, ou un espace archivé, se refusent", async () => {
    const roomId = await roomOf(mine);
    const outside = await drawSetup(ctx, roomId, "Loin", [table(11, 4)]).expect(400);
    expect(outside.body).toMatchObject({ code: "seating.table.invalid" });
    await ctx.asSub(LISE).post(`${ROOMS}/${roomId}/archive`).send({ version: 1 }).expect(204);
    const archived = await drawSetup(ctx, roomId, "Cabaret", CABARET).expect(409);
    expect(archived.body).toMatchObject({ code: "seating.room.archived" });
  });
});

describe("la mise en place d'une soirée", () => {
  it("se copie à l'ouverture ; la corriger ensuite ne change pas le plan", async () => {
    const roomId = await roomOf(mine);
    const setupId = await cabaretOf(roomId);
    await open({ roomId, setupId }).expect(204);
    await correct(setupId, { name: "Cabaret", tables: [], version: 1 }).expect(204);
    expect((await planOf(ctx, mine.sessionId)).spaces).toMatchObject([{ roomId, setupId }]);
    expect(await numbers()).toEqual([
      [1, 4],
      [9, 2],
    ]);
  });

  it("d'un autre espace, archivée, inconnue ou sans espace : refusée, rien ne s'ouvre", async () => {
    const roomId = await roomOf(mine);
    const elsewhere = await cabaretOf(await roomOf(mine));
    const archived = await cabaretOf(roomId);
    await pass(archived, "archive", 1).expect(204);
    const answers = [
      await open({ roomId, setupId: elsewhere }).expect(404),
      await open({ roomId, setupId: "inconnue" }).expect(404),
      await open({ roomId, setupId: archived }).expect(409),
      await open({ roomId: null, setupId: elsewhere }).expect(400),
    ];
    expect(answers.map((answer) => jsonBody<{ code: string }>(answer).code)).toEqual([
      "seating.setup.not_found",
      "seating.setup.not_found",
      "seating.setup.archived",
      "seating.space.setup_without_room",
    ]);
    expect(await ctx.prisma.seatingPlan.count()).toBe(0);
  });

  it("se copie avec un espace ajouté, ses numéros pris renumérotés", async () => {
    await openedPlan(ctx, mine, [table(1, 8)]);
    const roomId = await roomOf(mine);
    const setupId = await cabaretOf(roomId);
    await ctx
      .asSub(LISE)
      .post(`${planPath(mine.sessionId)}/spaces`)
      .set(INTENT_KEY, freshIntent())
      .send({ roomId, setupId, xCm: 2_000, yCm: 0 })
      .expect(204);
    expect((await planOf(ctx, mine.sessionId)).spaces[1]).toMatchObject({ roomId, setupId });
    expect(await numbers()).toEqual([
      [1, 8],
      [2, 4],
      [9, 2],
    ]);
  });

  it("change tant que personne n'y est assis ; ensuite, elle se refuse", async () => {
    const dupont = await booked(ctx, mine, "Dupont", 2);
    const roomId = await roomOf(mine);
    const cabaret = await cabaretOf(roomId);
    const dinner = idOf(await drawSetup(ctx, roomId, "Dîner assis", DINNER).expect(201));
    await open({ roomId, setupId: cabaret }).expect(204);

    await layOut(1, dinner).expect(204);
    const laid = await planOf(ctx, mine.sessionId);
    await layOut(1, dinner).expect(204);
    expect(await planOf(ctx, mine.sessionId)).toEqual(laid);
    expect(laid.spaces).toMatchObject([{ setupId: dinner }]);
    expect(await numbers()).toEqual([
      [1, 8],
      [2, 8],
    ]);

    await gesture(ctx, mine.sessionId, "placements", {
      bookingRefs: [dupont.ref],
      tableIds: [tableId(laid, 2)],
      sectionNumber: null,
    }).expect(204);
    for (const next of [cabaret, null]) {
      const occupied = await layOut(1, next).expect(409);
      expect(occupied.body).toMatchObject({ code: "seating.table.occupied" });
    }
    expect((await planOf(ctx, mine.sessionId)).seatedCount).toBe(2);

    await gesture(ctx, mine.sessionId, "releases", { bookingRefs: [dupont.ref] }).expect(204);
    await layOut(1, null).expect(204);
    expect(await numbers()).toEqual([]);

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: mine.sessionId, type: "seating_plan.space_laid_out" },
      orderBy: { id: "asc" },
    });
    expect(facts.map(({ payload }) => payload)).toMatchObject([
      { roomId, setupId: dinner, tableCount: 2, seatCount: 16 },
      { roomId, setupId: null, tableCount: 0, seatCount: 0 },
    ]);
  });

  it("celle d'un autre espace se refuse, et un espace dessiné vide n'en a pas", async () => {
    const elsewhere = await cabaretOf(await roomOf(mine));
    await open({ roomId: await roomOf(mine), setupId: null }).expect(204);
    const foreign = await layOut(1, elsewhere).expect(404);
    expect(foreign.body).toMatchObject({ code: "seating.setup.not_found" });
    await layOut(9, elsewhere).expect(404);

    await ctx.prisma.seatingPlan.deleteMany();
    await open({ roomId: null, setupId: null }).expect(204);
    const bare = await layOut(1, elsewhere).expect(409);
    expect(bare.body).toMatchObject({ code: "seating.space.bare" });
  });
});

describe("le mur des mises en place", () => {
  it("celles d'une autre société répondent comme si elles n'existaient pas", async () => {
    const theirs = await laidRoom(ctx, await venueOf(ctx, other), DINNER);
    const id = theirs.setupId ?? "";
    const lise = ctx.asSub(LISE);
    const unknownRoom = { code: "seating.room.not_found" };
    for (const roomId of [theirs.roomId, "inconnu"]) {
      const listed = await lise.get(`${ROOMS}/${roomId}/setups`).expect(404);
      expect(listed.body).toMatchObject(unknownRoom);
      const drawn = await drawSetup(ctx, roomId, "Prise", [], LISE).expect(404);
      expect(drawn.body).toMatchObject(unknownRoom);
    }
    for (const setupId of [id, "inconnue"]) {
      const answers = [
        await lise.get(`${SETUPS}/${setupId}`).expect(404),
        await correct(setupId, { name: "Prise", tables: [], version: 1 }).expect(404),
        await pass(setupId, "archive", 1).expect(404),
        await pass(setupId, "restore", 1).expect(404),
      ];
      for (const { body } of answers) {
        expect(body).toMatchObject({ code: "seating.setup.not_found" });
      }
    }
    const kept = await ctx.asSub(ADMIN).get(`${SETUPS}/${id}`).expect(200);
    expect(kept.body).toMatchObject({ name: "Dîner assis", archived: false, version: 1 });
  });

  it("ni leur plan ni le mien ne les prennent ; sans le droit, rien ne s'ouvre", async () => {
    const theirs = await laidRoom(ctx, await venueOf(ctx, other), DINNER);
    const id = theirs.setupId ?? "";
    await openedPlan(ctx, mine, []);
    expect((await layOut(1, id, ADMIN).expect(404)).body).toMatchObject({
      code: "seating.setup.not_found",
    });
    await openedPlan(ctx, other, []);
    expect((await layOut(1, null, LISE, other).expect(404)).body).toMatchObject({
      code: "seating.subject.not_found",
    });
    await ctx.asSub(MARIE_SUB).get(`${SETUPS}/${id}`).expect(403);
  });
});
