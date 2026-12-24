/**
 * E2E de **la billetterie sans ses clés** (`plan-e2.md`, § 10) : l'API
 * démarre, et s'inscrire, voir ses billets ou en rendre un répondent 503 en le
 * disant, sans rien écrire. Les deux ports sont construits comme l'API les
 * construirait sans `FOLIE_EVENT_ACCESS_KEY` ni `FOLIE_EVENT_TICKET_KEYS`.
 */
import { AccessTokens } from "../src/folie-event/ticketing/keys/domain/access-tokens.js";
import { TicketSigner } from "../src/folie-event/ticketing/keys/domain/ticket-signer.js";
import { Ed25519TicketSigner } from "../src/folie-event/ticketing/keys/infrastructure/ed25519-ticket-signer.js";
import { HmacAccessTokens } from "../src/folie-event/ticketing/keys/infrastructure/hmac-access-tokens.js";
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
      { token: AccessTokens, value: new HmacAccessTokens(null) },
      { token: TicketSigner, value: new Ed25519TicketSigner(null) },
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
    expect(jsonBody<{ message: string }>(refused).message).toMatch(/pas encore configurée/u);
    await myTickets(ctx, "r1.x").expect(503);
    await giveBack(ctx, "r1.x", "tk1").expect(503);

    expect(await ctx.prisma.folieEventRegistration.count()).toBe(0);
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
    await ctx.http().get("/health").expect(200);
  });
});
