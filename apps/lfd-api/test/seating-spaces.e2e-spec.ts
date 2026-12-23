/**
 * E2E de **plusieurs espaces dans une même soirée** (`plan-des-salles.md`), sur le vrai
 * Postgres : poser, déplacer avec ses convives, retirer, et le mur des sociétés.
 */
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
  LISE,
  openedPlan,
  planOf,
  planPath,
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
  const image = await poster(ctx, 981);
  mine = await readyEvent(ctx, arcs, image);
  other = await readyEvent(ctx, isere, image);
  await move(ctx, mine.id, "publish", READY).expect(204);
});

const drawn = async (event: ReadyEvent, tables = [table(1, 4)]) =>
  jsonBody<{ id: string }>(await drawRoom(ctx, await venueOf(ctx, event), tables).expect(201)).id;

const spaces = () => `${planPath(mine.sessionId)}/spaces`;
const add = (roomId: string, xCm: number, intent = freshIntent(), sub = ADMIN) =>
  ctx.asSub(sub).post(spaces()).set(INTENT_KEY, intent).send({ roomId, xCm, yCm: 0 });

describe("plusieurs espaces dans une soirée", () => {
  it("se pose une fois, se déplace avec ses convives, se retire vide", async () => {
    const dupont = await booked(ctx, mine, "Dupont", 2);
    await openedPlan(ctx, mine, [table(1, 4)]);
    const second = await drawn(mine);
    const intent = freshIntent();
    await add(second, -2_000, intent, LISE).expect(204);
    await add(second, -2_000, intent, LISE).expect(204);

    const opened = await planOf(ctx, mine.sessionId);
    expect(opened.spaces.map(({ number, xCm }) => [number, xCm])).toEqual([
      [1, 0],
      [2, -2_000],
    ]);
    // Leur table 1 portait un numéro déjà pris.
    expect(opened.tables.map(({ number, xCm }) => [number, xCm])).toEqual([
      [1, 200],
      [2, -1_800],
    ]);

    await gesture(ctx, mine.sessionId, "placements", {
      bookingRefs: [dupont.ref],
      tableIds: [tableId(opened, 2)],
      sectionNumber: null,
    }).expect(204);
    const lise = ctx.asSub(LISE);
    await lise.put(`${spaces()}/2`).send({ xCm: 0, yCm: 1_000 }).expect(204);
    const moved = await planOf(ctx, mine.sessionId);
    expect(moved.tables.map(({ number, xCm, yCm }) => [number, xCm, yCm])).toEqual([
      [1, 200, 300],
      [2, 200, 1_300],
    ]);
    expect(moved.seatedCount).toBe(2);

    const occupied = await lise.delete(`${spaces()}/2`).expect(409);
    expect(occupied.body).toMatchObject({ code: "seating.table.occupied" });
    await gesture(ctx, mine.sessionId, "releases", { bookingRefs: [dupont.ref] }).expect(204);
    await lise.delete(`${spaces()}/2`).expect(204);
    const after = await planOf(ctx, mine.sessionId);
    expect(after.tables.map(({ number }) => number)).toEqual([1]);
    const last = await lise.delete(`${spaces()}/1`).expect(409);
    expect(last.body).toMatchObject({ code: "seating.space.last" });

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: mine.sessionId, type: { startsWith: "seating_plan.space" } },
      orderBy: { id: "asc" },
    });
    expect(facts.map(({ type }) => type)).toEqual([
      "seating_plan.space_added",
      "seating_plan.space_moved",
      "seating_plan.space_removed",
    ]);
  });

  it("refuse de recouvrir, de poser deux fois, et l'espace d'un autre lieu", async () => {
    await openedPlan(ctx, mine, []);
    const second = await drawn(mine);
    expect((await add(second, 1_999).expect(409)).body).toMatchObject({
      code: "seating.space.overlap",
    });
    await add(second, 2_000).expect(204);
    expect((await add(second, 4_000).expect(409)).body).toMatchObject({
      code: "seating.space.already_placed",
    });
    await add(await drawn(other), 4_000).expect(404);
  });

  it("le plan d'une autre société répond comme s'il n'existait pas", async () => {
    await openedPlan(ctx, other, []);
    const path = `${planPath(other.sessionId)}/spaces`;
    const lise = ctx.asSub(LISE);
    await lise
      .post(path)
      .set(INTENT_KEY, freshIntent())
      .send({ roomId: await drawn(mine), xCm: 2_000, yCm: 0 })
      .expect(404);
    await lise.put(`${path}/1`).send({ xCm: 10, yCm: 0 }).expect(404);
    await lise.delete(`${path}/1`).expect(404);
  });
});
