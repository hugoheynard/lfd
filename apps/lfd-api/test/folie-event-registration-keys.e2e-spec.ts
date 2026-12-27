/**
 * E2E de **la billetterie dont les clés ne se chargent pas**
 * (`plan-cles-des-billets.md`, § 4) : l'API démarre, la boutique répond, et
 * s'inscrire, voir ses billets ou en rendre un répondent 503 en le disant, sans
 * rien écrire. Seule la lecture des clés est en panne, comme si la base n'avait
 * pas répondu à elle ; tout le reste est vrai.
 */
import { TicketingKeySource } from "../src/folie-event/ticketing/keys/infrastructure/ticketing-key-source.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { body, giveBack, myTickets, register } from "./folie-event-registration-scene.js";
import { eventScene, poster } from "./folie-event-scene.js";
import { READY, move, readyEvent, takenInBase } from "./folie-event-seats-scene.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      {
        token: TicketingKeySource,
        value: { readAll: () => Promise.reject(new Error("la base ne répond pas (e2e)")) },
      },
    ],
  });
});
afterAll(async () => {
  await ctx.close();
});

describe("Folie Events — la billetterie sans ses clés", () => {
  it("l'API sert, et les routes de la billetterie répondent 503 sans rien écrire", async () => {
    await ctx.reset();
    const { arcs } = await eventScene(ctx);
    const event = await readyEvent(ctx, arcs, await poster(ctx, 936));
    await move(ctx, event.id, "publish", READY).expect(204);

    const refused = await register(ctx, event.slug, body(event)).expect(503);
    expect(refused.body).toMatchObject({ code: "folie_event.ticketing.keys_missing" });
    expect(jsonBody<{ message: string }>(refused).message).toMatch(
      /momentanément indisponibles.*rien n'a été enregistré/u,
    );
    await myTickets(ctx, "r1.x").expect(503);
    await giveBack(ctx, "r1.x", "tk1").expect(503);

    expect(await ctx.prisma.folieEventRegistration.count()).toBe(0);
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
    await ctx.http().get("/health").expect(200);
    await ctx.http().get("/shop/catalogue").expect(200);
  });
});
