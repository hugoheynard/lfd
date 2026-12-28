/**
 * E2E du **parcours d'achat** de Folie Event (`plan-e4.md`, lot E4.6, § 5.7) :
 * un compteur par événement, séance, étape et jour de Paris, sans personne.
 * Les étapes du serveur montent dans la transaction du geste qu'elles
 * nomment ; l'écran envoie `viewed` et `selected` regroupés ; l'équipe lit le
 * tout, dans le mur de ses sociétés.
 *
 * Le vrai Postgres prouve l'`INSERT … ON CONFLICT DO UPDATE` (une clé naît puis
 * monte), le jour de Paris écrit en `DATE`, et que la table ne garde personne.
 */
import { instantToLocal } from "@lfd/contracts";

import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardFailed, cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { hirePaul, PAUL_SUB } from "./folie-event-guests-scene.js";
import { eventScene, EVENT_ROOT, MARIE_SUB, poster } from "./folie-event-scene.js";
import {
  HOLD_MINUTES,
  hold,
  linkAccount,
  opened,
  paying,
  sellingEvent,
  settled,
  sweep,
} from "./folie-event-purchases-scene.js";

const clock = new FixedClock(new Date());
const MINUTE_MS = 60_000;
const FUNNEL = "/folie-event/public/funnel";
let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;

interface FunnelView {
  readonly totals: readonly { readonly step: string; readonly count: number }[];
  readonly counts: readonly {
    readonly sessionId: string;
    readonly step: string;
    readonly day: string;
    readonly count: number;
  }[];
}

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_fn"),
    ],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  clock.set(new Date());
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  image = await poster(ctx, 936);
  await linkAccount(ctx, arcs);
});

const funnelOf = async (eventId: string) =>
  jsonBody<FunnelView>(
    await ctx.asSub("staff-e2e").get(`${EVENT_ROOT}/events/${eventId}/funnel`).expect(200),
  );
const totals = (view: FunnelView) =>
  Object.fromEntries(view.totals.map(({ step, count }) => [step, count]));

describe("Folie Events — le parcours d'achat (plan-e4, § 5.7)", () => {
  it("l'écran et les gestes font monter chaque étape, au jour de Paris", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const screen = (step: string) => ({ sessionId: event.sessionId, step });
    await ctx
      .http()
      .post(FUNNEL)
      .send({ steps: [screen("viewed"), screen("viewed"), screen("selected")] })
      .expect(204);

    const buyer = await paying(ctx, event, 2);
    await cardFailed(ctx, buyer.providerRef);
    await settled(ctx, buyer);
    const left = await opened(ctx, event);
    await hold(ctx, event, left, 1).expect(202);
    // Le jour des gestes, lu AVANT d'avancer l'horloge : lancé peu avant minuit, le balayage
    // tombe le lendemain (échec du 2026-12-24 à 23 h 56).
    const day = instantToLocal(clock.now()).day;
    clock.set(new Date(clock.now().getTime() + HOLD_MINUTES * MINUTE_MS));
    await sweep(ctx).expect(200);

    const view = await funnelOf(event.id);
    expect(totals(view)).toEqual({
      viewed: 2,
      selected: 1,
      held: 2,
      paying: 1,
      paid: 1,
      expired: 1,
      failed: 1,
    });
    expect(view.counts.every((row) => row.sessionId === event.sessionId)).toBe(true);
    expect(view.counts.find(({ step }) => step === "held")).toMatchObject({ day, count: 2 });
    const columns = Object.keys(await ctx.prisma.folieEventFunnelStep.findFirstOrThrow());
    expect(columns.sort()).toEqual(
      ["count", "day", "eventId", "legalEntityId", "sessionId", "step"].sort(),
    );
  });

  it("l'écran : une séance inconnue se tait, une étape du serveur ou un paquet trop gros est refusé", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    await ctx
      .http()
      .post(FUNNEL)
      .send({ steps: [{ sessionId: "inconnue", step: "viewed" }] })
      .expect(204);
    await ctx
      .http()
      .post(FUNNEL)
      .send({ steps: [{ sessionId: event.sessionId, step: "paid" }] })
      .expect(400);
    const many = Array.from({ length: 21 }, () => ({ sessionId: event.sessionId, step: "viewed" }));
    await ctx.http().post(FUNNEL).send({ steps: many }).expect(400);
    expect(await ctx.prisma.folieEventFunnelStep.count()).toBe(0);
  });

  it("se lit sous le droit des inscrits, dans le mur : 404 hors des sociétés de la personne, ou inconnu", async () => {
    await linkAccount(ctx, isere);
    const other = await sellingEvent(ctx, isere, image, { capacity: 10 });
    await hirePaul(ctx, [arcs]);
    await ctx.asSub(PAUL_SUB).get(`${EVENT_ROOT}/events/${other.id}/funnel`).expect(404);
    // Sans le droit des inscrits, la route se ferme avant le mur.
    await ctx.asSub(MARIE_SUB).get(`${EVENT_ROOT}/events/${other.id}/funnel`).expect(403);
    await ctx.asSub("staff-e2e").get(`${EVENT_ROOT}/events/inconnu/funnel`).expect(404);
    expect(totals(await funnelOf(other.id))).toMatchObject({ viewed: 0, paid: 0 });
  });
});
