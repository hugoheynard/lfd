/**
 * E2E des **codes promo de Folie Event** (`plan-e4.md`, lot E4.5, § 5.6 et
 * § 3 bis, question 9) : l'équipe crée un code, un acheteur le pose sur sa
 * sélection, l'utilisation se prend comme une place et revient à l'échéance,
 * la commande paie le total remisé sans passer sous le plancher, un tarif
 * caché s'ouvre par le code.
 *
 * Seul le vrai Postgres prouve l'écriture conditionnelle sur `used`, la
 * transition qui le fait redescendre une fois, et l'unicité insensible à la casse.
 */
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardPaid, cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { nextIp } from "./folie-event-registration-scene.js";
import { eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import { put, read, type ReadyEvent, resent } from "./folie-event-seats-scene.js";
import {
  HOLD_MINUTES,
  PRICE_CENTS,
  SECRET_HEADER,
  SELECTIONS,
  hold,
  linkAccount,
  opened,
  pay,
  provider,
  sellingEvent,
  sweep,
  type Opened,
} from "./folie-event-purchases-scene.js";

// L'horloge de l'API, recalée sur maintenant avant chaque test : seules les échéances l'avancent.
const clock = new FixedClock(new Date());
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_pc"),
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
  image = await poster(ctx, 934);
  await linkAccount(ctx, arcs);
});

const admin = () => ctx.asSub("staff-e2e");
const codesOf = (eventId: string) => `/folie-event/admin/events/${eventId}/promo-codes`;

/** Un code de 20 % sur le tarif de l'événement, valable de la veille au lendemain. */
async function declared(event: ReadyEvent, over: Record<string, unknown> = {}): Promise<string> {
  const now = clock.now().getTime();
  const response = await admin()
    .post(codesOf(event.id))
    .send({
      code: "noel",
      percentOff: 20,
      amountOffCents: null,
      ticketTypeIds: [event.ticketTypeId],
      maxUses: null,
      validFrom: new Date(now - DAY_MS).toISOString(),
      validUntil: new Date(now + DAY_MS).toISOString(),
      ...over,
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

function applied(selection: Opened, code: string) {
  return ctx
    .http()
    .post(`${SELECTIONS}/${selection.id}/promo`)
    .set("x-lfc-client-ip", nextIp())
    .set(SECRET_HEADER, selection.secret)
    .send({ code });
}

async function codeInBase(id: string) {
  return ctx.prisma.folieEventPromoCode.findUniqueOrThrow({ where: { id } });
}

/** Le plancher ou « caché » du tarif, posés par l'équipe sur l'événement en ligne. */
async function ticketType(event: ReadyEvent, data: { floorCents?: number; hidden?: boolean }) {
  const { version, ticketTypes } = await read(ctx, event.id);
  await put(ctx, event.id, "ticket-types", {
    version,
    ticketTypes: ticketTypes.map((type) => ({ ...resent(type), ...data })),
  }).expect(204);
}

describe("Folie Events — les codes promo, côté équipe", () => {
  it("crée, refuse les mêmes lettres en d'autres casses, modifie, archive et journalise", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const id = await declared(event);
    expect((await codeInBase(id)).code).toBe("NOEL");
    await admin()
      .post(codesOf(event.id))
      .send({
        code: " Noel ",
        percentOff: null,
        amountOffCents: 300,
        ticketTypeIds: [event.ticketTypeId],
        maxUses: 5,
        validFrom: null,
        validUntil: null,
      })
      .expect(409);

    const terms = {
      percentOff: null,
      amountOffCents: 500,
      ticketTypeIds: [event.ticketTypeId],
      maxUses: 3,
      validFrom: null,
      validUntil: null,
    };
    await admin()
      .put(`${codesOf(event.id)}/${id}`)
      .send(terms)
      .expect(204);
    await admin()
      .put(`${codesOf(event.id)}/${id}`)
      .send(terms)
      .expect(204);
    await admin()
      .post(`${codesOf(event.id)}/${id}/archive`)
      .expect(204);
    await admin()
      .post(`${codesOf(event.id)}/${id}/archive`)
      .expect(204);

    const list = jsonBody<{ code: string; amountOffCents: number; archivedAt: string | null }[]>(
      await admin().get(codesOf(event.id)).expect(200),
    );
    expect(list).toMatchObject([{ code: "NOEL", amountOffCents: 500 }]);
    expect(list[0]?.archivedAt).not.toBeNull();
    await ctx.drain();
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: id },
      orderBy: { id: "asc" },
    });
    expect(facts.map(({ type }) => type)).toEqual([
      "folie_event_promo_code.declared",
      "folie_event_promo_code.revised",
      "folie_event_promo_code.archived",
    ]);
    // Archivé, ses lettres se libèrent.
    await declared(event);
  });

  it("refuse un tarif d'un autre événement, et répond 404 hors du mur", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    await linkAccount(ctx, isere);
    const other = await sellingEvent(ctx, isere, image, { capacity: 10 });
    await admin()
      .post(codesOf(event.id))
      .send({
        code: "AUTRE",
        percentOff: 10,
        amountOffCents: null,
        ticketTypeIds: [other.ticketTypeId],
        maxUses: null,
        validFrom: null,
        validUntil: null,
      })
      .expect(400);
    await ctx.asSub(MARIE_SUB).get(codesOf(other.id)).expect(404);
  });
});

describe("Folie Events — poser un code sur sa sélection", () => {
  it("la dernière utilisation disputée par deux sélections : une seule l'a", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const id = await declared(event, { maxUses: 1 });
    const [a, b] = await Promise.all([opened(ctx, event), opened(ctx, event)]);
    if (a === undefined || b === undefined) throw new RangeError("deux sélections attendues");
    const statuses = (await Promise.all([applied(a, "NOEL"), applied(b, "noel")])).map(
      ({ status }) => status,
    );
    expect([...statuses].sort()).toEqual([204, 409]);
    expect(await codeInBase(id)).toMatchObject({ used: 1, overused: 0 });
    expect(await ctx.prisma.folieEventPromoUse.count({ where: { promoCodeId: id } })).toBe(1);
  });

  it("un code inconnu ou hors de sa fenêtre reçoit la même réponse", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const now = clock.now().getTime();
    await declared(event, { code: "DEMAIN", validFrom: new Date(now + DAY_MS / 2).toISOString() });
    const selection = await opened(ctx, event);
    await applied(selection, "INCONNU").expect(400);
    await applied(selection, "demain").expect(400);
  });

  it("l'échéance rend l'utilisation : le compteur redescend, une seule fois", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const id = await declared(event, { maxUses: 1 });
    const selection = await opened(ctx, event);
    await hold(ctx, event, selection, 1).expect(202);
    await applied(selection, "NOEL").expect(204);
    expect((await codeInBase(id)).used).toBe(1);

    clock.set(new Date(clock.now().getTime() + (HOLD_MINUTES + 1) * MINUTE_MS));
    await sweep(ctx).expect(200);
    await sweep(ctx).expect(200);

    expect((await codeInBase(id)).used).toBe(0);
    const use = await ctx.prisma.folieEventPromoUse.findFirstOrThrow({
      where: { promoCodeId: id },
    });
    expect(use.state).toBe("released");
    // L'utilisation rendue sert à quelqu'un d'autre.
    const next = await opened(ctx, event);
    await applied(next, "NOEL").expect(204);
  });
});

describe("Folie Events — payer avec un code", () => {
  it("paie le total remisé, jamais sous le plancher, et les billets impriment le prix payé", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    await ticketType(event, { floorCents: 1300 });
    const id = await declared(event);
    const selection = await opened(ctx, event);
    await hold(ctx, event, selection, 2).expect(202);
    await applied(selection, "noel").expect(204);

    const view = jsonBody<{ totalCents: number; discountCents: number; promo: { code: string } }>(
      await ctx
        .http()
        .get(`${SELECTIONS}/${selection.id}`)
        .set(SECRET_HEADER, selection.secret)
        .expect(200),
    );
    // 20 % de 15 € = 12 €, sous le plancher de 13 € : la place paie 13 €.
    expect(view).toMatchObject({
      totalCents: 2600,
      discountCents: 2 * PRICE_CENTS - 2600,
      promo: { code: "NOEL" },
    });

    const started = jsonBody<{ purchaseId: string; amountCents: number }>(
      await pay(ctx, selection).expect(200),
    );
    expect(started.amountCents).toBe(2600);
    await cardPaid(ctx, provider(ctx).issued.at(-1) ?? "");

    const tickets = await ctx.prisma.folieEventTicket.findMany({
      where: { purchaseId: started.purchaseId },
    });
    expect(tickets.map(({ printPriceCents }) => printPriceCents)).toEqual([1300, 1300]);
    const use = await ctx.prisma.folieEventPromoUse.findFirstOrThrow({
      where: { promoCodeId: id },
    });
    expect(use.state).toBe("converted");
    expect((await codeInBase(id)).used).toBe(1);
  });

  it("un tarif caché est inconnu sans code, et s'ouvre par le code qui le vise", async () => {
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    await ticketType(event, { hidden: true });
    await declared(event);
    const selection = await opened(ctx, event);
    await hold(ctx, event, selection, 1).expect(400);

    await applied(selection, "NOEL").expect(204);
    await hold(ctx, event, selection, 1).expect(202);

    const started = jsonBody<{ amountCents: number }>(await pay(ctx, selection).expect(200));
    expect(started.amountCents).toBe(1200);
  });
});
