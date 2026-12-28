/**
 * E2E du **réglage SIBIL** de Folie Event (`plan-e5.md`, § 12.2 q14, lot E5.8) :
 * l'équipe dit, événement par événement, s'il relève de la déclaration de
 * billetterie au ministère de la Culture. Le vrai Postgres prouve la colonne
 * relue, le fait écrit une fois et le mur entre sociétés.
 */
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import { EVENT_ROOT, MARIE_SUB, eventScene, poster } from "./folie-event-scene.js";
import { READY, move, put, read, readyEvent } from "./folie-event-seats-scene.js";

let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  image = await poster(ctx, 933);
});

describe("Folie Events — le réglage SIBIL", () => {
  it("naît décoché, se coche en ligne, se relit, et se journalise une fois", async () => {
    const event = await readyEvent(ctx, arcs, image);
    await move(ctx, event.id, "publish", READY).expect(204);
    const before = await read(ctx, event.id);
    expect(before.reportsToSibil).toBe(false);

    const body = { version: before.version, reportsToSibil: true };
    await put(ctx, event.id, "sibil", body).expect(204);
    await put(ctx, event.id, "sibil", body).expect(204);

    const after = await read(ctx, event.id);
    expect(after).toMatchObject({ reportsToSibil: true, version: before.version + 1 });
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_event_event.sibil_changed" },
    });
    expect(facts).toHaveLength(1);
    expect(facts[0]?.payload).toMatchObject({ legalEntityId: arcs, reportsToSibil: true });
  });

  it("refuse une version périmée et un corps qui n'est pas un booléen", async () => {
    const event = await readyEvent(ctx, arcs, image);
    const { version } = await read(ctx, event.id);
    await put(ctx, event.id, "sibil", { version: version - 1, reportsToSibil: true }).expect(409);
    await put(ctx, event.id, "sibil", { version, reportsToSibil: "oui" }).expect(400);
  });

  it("n'existe pas hors des sociétés de la personne", async () => {
    const event = await readyEvent(ctx, isere, image);
    await ctx
      .asSub(MARIE_SUB)
      .put(`${EVENT_ROOT}/events/${event.id}/sibil`)
      .send({ version: READY, reportsToSibil: true })
      .expect(404);
  });
});
