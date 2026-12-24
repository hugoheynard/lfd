/**
 * E2E de la **vente payante ouverte** (`plan-e4.md`, lot E4.6, § 5.1, § 5.8,
 * § 13) : un événement payant se publie quand tout est réglé — taux, carte
 * cochée et prête pour la société, sans virement —, un tarif gratuit qui a des
 * inscrits ne devient pas payant, un code promo ne rend aucun billet payant
 * gratuit, et « payer » n'est permis qu'avant l'échéance, une seule fois, la
 * tenue bornée par `paying_until`. En ligne, chaque écriture sur les prix ou le
 * paiement relit le compte chez `payment`, comme la publication.
 *
 * Le vrai Postgres prouve ce que les doubles ne tiennent pas : la lecture des
 * comptes chez `payment` au moment de publier ou d'écrire, et l'échéance du paiement écrite
 * en base, que le balayage lit.
 */
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { E2E_CARD_ACCOUNT, cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { eventScene, EVENT_ROOT, poster } from "./folie-event-scene.js";
import {
  HOLD_MINUTES,
  PAYING_GRACE_MINUTES,
  PRICE_CENTS,
  SECRET_HEADER,
  SELECTIONS,
  hold,
  linkAccount,
  opened,
  pay,
  paying,
  provider,
  sellingEvent,
  sweep,
} from "./folie-event-purchases-scene.js";
import {
  READY,
  move,
  put,
  read,
  readyEvent,
  takeSeats,
  takenInBase,
  resent,
} from "./folie-event-seats-scene.js";

const clock = new FixedClock(new Date());
const MINUTE_MS = 60_000;
let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: Clock, value: clock },
      cardProvidersOverride("pi_pp"),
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
  image = await poster(ctx, 935);
});

const CARD = {
  vatRatePercent: 5.5,
  holdMinutes: HOLD_MINUTES,
  latePaymentPolicy: "refund",
  paymentMethods: ["card"],
  cardAccount: E2E_CARD_ACCOUNT,
};

/** Un brouillon prêt dont le tarif passe à 15 €, réglé par `payment`. */
async function paidDraft(payment: object) {
  const event = await readyEvent(ctx, arcs, image, { capacity: 10 });
  await put(ctx, event.id, "payment", { version: READY, ...payment }).expect(204);
  const { version, ticketTypes } = await read(ctx, event.id);
  await put(ctx, event.id, "ticket-types", {
    version,
    ticketTypes: ticketTypes.map((type) => ({ ...resent(type), priceCents: PRICE_CENTS })),
  }).expect(204);
  return event;
}

async function publishRefusal(id: string): Promise<string> {
  const { version } = await read(ctx, id);
  return jsonBody<{ message: string }>(await move(ctx, id, "publish", version).expect(409)).message;
}

describe("Folie Events — publier un événement payant (plan-e4, § 5.1)", () => {
  it("dit chaque geste qui manque : taux, carte, virement, compte de la société", async () => {
    const bare = await paidDraft({ ...CARD, vatRatePercent: null, paymentMethods: ["transfer"] });
    const message = await publishRefusal(bare.id);
    expect(message).toContain("donnez un taux de TVA à l'événement");
    expect(message).toContain("cochez la carte, le seul moyen de paiement ouvert");
    expect(message).toContain("décochez le virement : il arrive avec la facture");
    expect(message).not.toContain("pas encore ouverte");

    const unlinked = await paidDraft(CARD);
    expect(await publishRefusal(unlinked.id)).toContain(
      `faites rattacher un compte de carte prêt à la société : « ${E2E_CARD_ACCOUNT} »`,
    );
  });

  it("l'écran lit les mêmes manques sans publier, et plus rien une fois tout réglé", async () => {
    const gaps = async (id: string) =>
      jsonBody<{ missing: readonly string[] }>(
        await ctx.asSub("staff-e2e").get(`${EVENT_ROOT}/events/${id}/publication-gaps`).expect(200),
      ).missing;
    const event = await paidDraft(CARD);
    expect((await gaps(event.id)).join()).toContain("faites rattacher un compte de carte prêt");
    await linkAccount(ctx, arcs);
    expect(await gaps(event.id)).toEqual([]);
    expect((await read(ctx, event.id)).status).toBe("draft");
  });

  it("tout réglé et le compte rattaché : publié, et la place se paie", async () => {
    await linkAccount(ctx, arcs);
    const event = await paidDraft(CARD);
    await move(ctx, event.id, "publish", (await read(ctx, event.id)).version).expect(204);
    expect((await read(ctx, event.id)).status).toBe("published");
    const buyer = await paying(ctx, event, 2);
    const purchase = await ctx.prisma.folieEventPurchase.findUniqueOrThrow({
      where: { id: buyer.purchaseId },
    });
    expect(purchase.totalCents).toBe(2 * PRICE_CENTS);
  });

  it("un tarif gratuit qui a des inscrits ne devient pas payant", async () => {
    await linkAccount(ctx, arcs);
    const event = await readyEvent(ctx, arcs, image, { capacity: 10 });
    await put(ctx, event.id, "payment", { version: READY, ...CARD }).expect(204);
    await move(ctx, event.id, "publish", READY + 1).expect(204);
    await takeSeats(ctx, event.sessionId, 2);
    const { version, ticketTypes } = await read(ctx, event.id);
    const refused = await put(ctx, event.id, "ticket-types", {
      version,
      ticketTypes: ticketTypes.map((type) => ({ ...resent(type), priceCents: PRICE_CENTS })),
    }).expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toContain(
      "a déjà 2 places prises à 0 € : il ne devient pas payant",
    );
  });
});

describe("Folie Events — en ligne, une écriture qui vend relit le compte (§ 13)", () => {
  /** Publié gratuit, la carte cochée sur le compte des e2e. */
  async function freeOnline(legalEntityId: string) {
    const event = await readyEvent(ctx, legalEntityId, image, { capacity: 10 });
    await put(ctx, event.id, "payment", { version: READY, ...CARD }).expect(204);
    await move(ctx, event.id, "publish", READY + 1).expect(204);
    return event;
  }

  /** Le tarif passe à {@link PRICE_CENTS} ; la réponse, au statut attendu. */
  async function madePaid(id: string, status: number) {
    const { version, ticketTypes } = await read(ctx, id);
    return put(ctx, id, "ticket-types", {
      version,
      ticketTypes: ticketTypes.map((type) => ({ ...resent(type), priceCents: PRICE_CENTS })),
    }).expect(status);
  }

  it("un tarif rendu payant sans compte prêt est refusé, et rien ne s'écrit", async () => {
    const event = await freeOnline(arcs);
    const before = await read(ctx, event.id);
    const refused = await madePaid(event.id, 409);
    expect(jsonBody<{ message: string }>(refused).message).toContain(
      `faites rattacher un compte de carte prêt à la société : « ${E2E_CARD_ACCOUNT} »`,
    );
    const after = await read(ctx, event.id);
    expect(after.version).toBe(before.version);
    expect(after.ticketTypes.map(({ priceCents }) => priceCents)).toEqual([0]);
  });

  it("le compte rattaché à la société : le tarif passe payant", async () => {
    await linkAccount(ctx, arcs);
    const event = await freeOnline(arcs);
    await madePaid(event.id, 204);
    expect((await read(ctx, event.id)).ticketTypes[0]?.priceCents).toBe(PRICE_CENTS);
  });

  it("un compte rattaché à une autre société est refusé dès l'écriture", async () => {
    await linkAccount(ctx, arcs);
    const event = await freeOnline(isere);
    const refused = await madePaid(event.id, 409);
    expect(jsonBody<{ message: string }>(refused).message).toContain(
      `« ${E2E_CARD_ACCOUNT} » n'encaisse pas pour elle`,
    );
  });

  it("la carte décochée sur un payant en ligne est refusée", async () => {
    await linkAccount(ctx, arcs);
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const { version } = await read(ctx, event.id);
    const refused = await put(ctx, event.id, "payment", {
      version,
      ...CARD,
      paymentMethods: [],
    }).expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toContain("cochez la carte");
    expect((await read(ctx, event.id)).version).toBe(version);
  });
});

describe("Folie Events — un code ne rend aucun billet payant gratuit (§ 13, q9)", () => {
  const codes = (eventId: string) => `${EVENT_ROOT}/events/${eventId}/promo-codes`;
  const terms = (ticketTypeId: string, over: object) => ({
    code: "OFFERT",
    percentOff: null,
    amountOffCents: null,
    ticketTypeIds: [ticketTypeId],
    maxUses: null,
    validFrom: null,
    validUntil: null,
    ...over,
  });

  it("refuse 100 % et une remise qui atteint le prix ; accepte un centime de moins", async () => {
    await linkAccount(ctx, arcs);
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const admin = ctx.asSub("staff-e2e");
    await admin
      .post(codes(event.id))
      .send(terms(event.ticketTypeId, { percentOff: 100 }))
      .expect(400);
    const atPrice = await admin
      .post(codes(event.id))
      .send(terms(event.ticketTypeId, { amountOffCents: PRICE_CENTS }))
      .expect(400);
    expect(jsonBody<{ message: string }>(atPrice).message).toContain("offrez le billet");
    await admin
      .post(codes(event.id))
      .send(terms(event.ticketTypeId, { amountOffCents: PRICE_CENTS - 1 }))
      .expect(201);
  });

  it("un prix baissé depuis : la pose du code est refusée, la sélection garde son prix", async () => {
    await linkAccount(ctx, arcs);
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    await ctx
      .asSub("staff-e2e")
      .post(codes(event.id))
      .send(terms(event.ticketTypeId, { amountOffCents: 1000 }))
      .expect(201);
    const { version } = await read(ctx, event.id);
    await put(ctx, event.id, `ticket-types/${event.ticketTypeId}/price-steps`, {
      version,
      steps: [],
      manualPriceCents: 900,
    }).expect(204);
    const selection = await opened(ctx, event);
    await hold(ctx, event, selection, 1).expect(202);
    const refused = await ctx
      .http()
      .post(`${SELECTIONS}/${selection.id}/promo`)
      .set(SECRET_HEADER, selection.secret)
      .send({ code: "offert" })
      .expect(409);
    expect(jsonBody<{ message: string }>(refused).message).toContain("rendrait gratuite");
    expect(await ctx.prisma.folieEventPromoUse.count()).toBe(0);
  });
});

describe("Folie Events — la défense publique de « payer » (§ 13, points 1 et 2)", () => {
  it("payer n'est permis qu'avant l'échéance : après, rien ne naît chez le prestataire", async () => {
    await linkAccount(ctx, arcs);
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const selection = await opened(ctx, event);
    await hold(ctx, event, selection, 1).expect(202);
    clock.set(new Date(clock.now().getTime() + HOLD_MINUTES * MINUTE_MS));
    const before = provider(ctx).issued.length;
    await pay(ctx, selection).expect(409);
    expect(provider(ctx).issued).toHaveLength(before);
    expect(await ctx.prisma.folieEventPurchase.count()).toBe(0);
  });

  it("une seule intention, une échéance de paiement à l'échéance + 15 min, puis les places reviennent", async () => {
    await linkAccount(ctx, arcs);
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paying(ctx, event, 2);
    await pay(ctx, buyer).expect(200);
    expect(provider(ctx).issued.filter((ref) => ref === buyer.providerRef)).toHaveLength(1);
    expect(
      await ctx.prisma.cardPayment.count({ where: { subjectType: "folie_event_order" } }),
    ).toBe(1);
    const row = await ctx.prisma.folieEventSelection.findUniqueOrThrow({
      where: { id: buyer.id },
    });
    expect(row.payingUntil?.getTime()).toBe(
      row.expiresAt.getTime() + PAYING_GRACE_MINUTES * MINUTE_MS,
    );

    // Après l'échéance de la sélection, rejouer « payer » rend la MÊME intention
    // (l'acheteur finit de payer) et ne prolonge rien : ni intention neuve, ni échéance.
    clock.set(new Date(row.expiresAt.getTime() + MINUTE_MS));
    const issued = provider(ctx).issued.length;
    const replay = jsonBody<{ purchaseId: string }>(await pay(ctx, buyer).expect(200));
    expect(replay.purchaseId).toBe(buyer.purchaseId);
    expect(provider(ctx).issued).toHaveLength(issued);
    const replayed = await ctx.prisma.folieEventSelection.findUniqueOrThrow({
      where: { id: buyer.id },
    });
    expect(replayed.payingUntil).toEqual(row.payingUntil);
    await sweep(ctx).expect(200);
    expect(await takenInBase(ctx, event.sessionId)).toBe(2);

    clock.set(row.payingUntil ?? row.expiresAt);
    await sweep(ctx).expect(200);
    expect(await takenInBase(ctx, event.sessionId)).toBe(0);
    const after = await ctx.prisma.folieEventSelection.findUniqueOrThrow({
      where: { id: buyer.id },
    });
    expect(after.state).toBe("expired");
  });
});
