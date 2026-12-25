/**
 * E2E des **cadeaux de commande** : la passation, le seuil sous verrou, les
 * annulations, la modification
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C4 à C9). L'argent et la
 * marchandise en aval ont leur suite (`order-gifts-downstream`).
 *
 * Ce que seul le vrai SQL prouve : que des commandes simultanées ne se partagent
 * pas la dernière place ; que chacun des chemins qui écrivent `cancelled` la
 * rend sans le savoir ; qu'un refus n'a rien écrit.
 */
import { randomUUID } from "node:crypto";

import { ORDER_GIFT_EXHAUSTED, type PlacedOrderResponse, type ShopQuoteView } from "@lfd/contracts";

import { PendingSettlementSweep } from "../src/lafoliecoffee/orders/application/services/pending-settlement-sweep.service.js";
import { OrderGiftExhaustedError } from "../src/lafoliecoffee/orders/domain/errors/order-gift-errors.js";
import { OrderGifts } from "../src/lafoliecoffee/orders/domain/ports/order-gifts.js";
import type {
  CreatedIntent,
  CreateIntentParams,
} from "../src/payment/card/domain/ports/card-provider-types.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { OrderStatus } from "../src/platform/database/client/client.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { ServiceDay } from "../src/production/channels/commerce/index.js";
import { E2eCardProvider, E2eCardProviders } from "./card-payments.js";
import { untilBlocked } from "./day-lock-race.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { stubAdminVerifier } from "./operations-at-commerce-scene.js";
import { payByCard, pickupSite, type PlacedTestOrder } from "./order-factory.js";
import {
  accountCustomer,
  amongLines,
  CIDER,
  createOffer,
  customer,
  detailOf,
  GALETTE,
  GIFT_OFFERS,
  giftDecor,
  giftedOrders,
  linesOf,
  moneyOf,
  offerBody,
  offerView,
  order,
  OTHER,
  sellCider,
  SOLD_CIDER,
  staffOnly,
  type TestCustomer,
} from "./order-gifts-scene.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const RACERS = 10;
const MINUTES_PER_DAY = 24 * 60;

/** Le prestataire doublé, qui peut faire attendre N demandes d'intention l'une l'autre. */
class GatheringCardProvider extends E2eCardProvider {
  private awaited = 0;
  private waiting: (() => void)[] = [];

  /** Les `count` prochaines intentions ne sortent qu'ensemble. */
  gather(count: number): void {
    this.awaited = count;
  }

  override async createIntent(params: CreateIntentParams): Promise<CreatedIntent> {
    const created = await super.createIntent(params);
    if (this.awaited > 0) {
      await new Promise<void>((resolve) => {
        this.waiting.push(resolve);
        if (this.waiting.length === this.awaited) {
          this.awaited = 0;
          this.waiting.splice(0).forEach((go) => {
            go();
          });
        }
      });
    }
    return created;
  }
}

class GatheringCardProviders extends E2eCardProviders {
  override readonly provider = new GatheringCardProvider("pi_gift");
}

const cards = new GatheringCardProviders("pi_gift");
let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: CardProviders, value: cards },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await giftDecor(ctx);
  cards.provider.issued.splice(0);
  cards.provider.cancelled.splice(0);
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);

/** Le corps qu'enverrait la boutique. L'agent du harnais confirme le total vu. */
async function body(over: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  return {
    idempotencyKey: randomUUID(),
    salesTerms: null,
    ...(await content([{ sku: GALETTE, quantity: 3 }])),
    ...over,
  };
}

async function content(lines: readonly { readonly sku: string; readonly quantity: number }[]) {
  return {
    fulfillmentMethod: "pickup",
    requestedWindow: { start: "07:00", end: "08:00" },
    pickupAddressId: await pickupSite(ctx.prisma),
    requestedDeliveryDate: serviceDay(),
    note: "",
    lines,
  };
}

const codeOf = (response: Parameters<typeof jsonBody>[0]) =>
  jsonBody<{ readonly code: string }>(response).code;

/** `count` passations parties ensemble, une par acheteur ; le statut de chacune. */
async function race(count: number) {
  const buyers: TestCustomer[] = [];
  const bodies: Record<string, unknown>[] = [];
  for (let index = 0; index < count; index += 1) {
    buyers.push(await customer(ctx));
    // Le total est donné : sans lui, l'agent chiffrerait chaque panier d'abord.
    bodies.push(await body({ expectedTotalCents: 6_300 }));
  }
  return Promise.all(
    buyers.map((buyer, index) => ctx.asSub(buyer.sub).post("/orders").send(bodies[index])),
  );
}

describe("la passation", () => {
  it("trois galettes, trois cidres sur une ligne offerte, relue par le client", async () => {
    const offerId = await createOffer(ctx);
    const buyer = await customer(ctx);

    const placed = jsonBody<PlacedOrderResponse>(
      await ctx
        .asSub(buyer.sub)
        .post("/orders")
        .send(await body({ expectedGiftOfferId: offerId, expectedGiftQuantity: 3 }))
        .expect(201),
    );

    expect(await linesOf(ctx, placed.id)).toEqual([`${GALETTE}×3`, `${CIDER}×3*`]);
    const { lines } = await detailOf(ctx, buyer.sub, placed.id);
    expect(lines.filter((line) => line.gift)).toMatchObject([
      { sku: CIDER, quantity: 3, unitPriceMillicents: 0, lineTotalCents: 0, vatRate: 20 },
    ]);
    expect((await offerView(ctx, offerId)).tally).toEqual({
      engagedOrders: 1,
      paidOrders: 0,
      remainingOrders: 499,
      engagedGifts: 3,
      remainingGifts: null,
    });
  });

  it("sans compte aussi, et par un écran qui n'annonce aucun cadeau", async () => {
    await createOffer(ctx, { rule: "per_order" });
    const placed = jsonBody<PlacedOrderResponse>(
      await ctx
        .http()
        .post("/shop/orders")
        .send(
          await body({
            buyer: { firstName: "Camille", email: "camille@visiteur.fr", phone: "0600000000" },
          }),
        )
        .expect(201),
    );

    expect(await linesOf(ctx, placed.id)).toEqual([`${GALETTE}×3`, `${CIDER}×1*`]);
  });

  it("le devis montre la ligne, et son total est celui du même panier sans offre", async () => {
    const quote = async () =>
      jsonBody<ShopQuoteView>(
        await ctx
          .http()
          .post("/shop/quote")
          .send({ lines: [{ sku: GALETTE, quantity: 2 }], fulfillment: null })
          .expect(200),
      );
    const without = await quote();
    await createOffer(ctx);

    const { lines, ...rest } = await quote();

    expect(rest).toEqual({ ...rest, ...without, lines: undefined });
    expect(rest.totalCents).toBe(without.totalCents);
    expect(rest.vat).toEqual(without.vat);
    expect(lines.filter((line) => line.gift)).toMatchObject([{ sku: CIDER, quantity: 2 }]);
  });

  it("rien sans galette, ni par la saisie de l'équipe, ni pour l'autre clientèle", async () => {
    await createOffer(ctx);
    const pro = await accountCustomer(ctx);
    const particular = await customer(ctx);

    await order(ctx, particular.id, { lines: [{ sku: OTHER, quantity: 2 }] });
    await order(ctx, pro.id, { companyId: pro.companyId, settlement: "account" });
    await staff()
      .post("/admin/orders")
      .set("Idempotency-Key", randomUUID())
      .send({
        companyId: pro.companyId,
        buyerUserId: pro.id,
        settlement: "account",
        ...(await content([{ sku: GALETTE, quantity: 1 }])),
      })
      .expect(201);

    expect(await giftedOrders(ctx)).toBe(0);
  });
});

describe("acheter un cidre n'en donne pas", () => {
  beforeEach(async () => {
    await sellCider(ctx);
    await createOffer(ctx);
  });

  it("une galette et deux cidres achetés : une bouteille offerte, deux payées, deux lignes", async () => {
    const buyer = await customer(ctx);
    const lines = [
      { sku: GALETTE, quantity: 1 },
      { sku: SOLD_CIDER, quantity: 2 },
    ];
    const quoted = jsonBody<ShopQuoteView>(
      await ctx.http().post("/shop/quote").send({ lines, fulfillment: null }).expect(200),
    );
    expect(quoted.lines.filter((line) => line.gift)).toMatchObject([{ sku: CIDER, quantity: 1 }]);

    const placed = await order(ctx, buyer.id, { lines });

    expect(await linesOf(ctx, placed.id)).toEqual([
      `${GALETTE}×1`,
      `${SOLD_CIDER}×2`,
      `${CIDER}×1*`,
    ]);
    const paid = (await moneyOf(ctx, placed.id)).lines.find((line) => line.sku === SOLD_CIDER);
    expect(paid?.lineTotalTtcCents).toBeGreaterThan(0);
  });

  it("des cidres seuls : aucun cadeau, et la boutique ne les annonce pas", async () => {
    const placed = await order(ctx, (await customer(ctx)).id, {
      lines: [{ sku: SOLD_CIDER, quantity: 6 }],
    });

    expect(await linesOf(ctx, placed.id)).toEqual([`${SOLD_CIDER}×6`]);
    const gifts = jsonBody<readonly { readonly skus: readonly string[] }[]>(
      await ctx.http().get("/shop/gifts").expect(200),
    );
    expect(gifts.map((gift) => gift.skus)).toEqual([[GALETTE]]);
  });

  it("à la modification non plus : le cadeau suit la galette, pas les cidres payés", async () => {
    const buyer = await customer(ctx);
    const placed = await order(ctx, buyer.id, {
      lines: [
        { sku: GALETTE, quantity: 2 },
        { sku: SOLD_CIDER, quantity: 4 },
      ],
    });
    await payByCard(ctx, placed);
    const revise = async (revision: number, lines: Parameters<typeof content>[0]) =>
      ctx
        .asSub(buyer.sub)
        .post(`/orders/${placed.id}/revisions`)
        .send({ expectedRevision: revision, ...(await content(lines)) })
        .expect(200);

    await revise(0, [
      { sku: GALETTE, quantity: 1 },
      { sku: SOLD_CIDER, quantity: 4 },
    ]);
    expect(await linesOf(ctx, placed.id)).toContain(`${CIDER}×1*`);

    await revise(1, [{ sku: SOLD_CIDER, quantity: 4 }]);
    expect(await linesOf(ctx, placed.id)).toEqual([`${SOLD_CIDER}×4`]);
  });
});

describe("les gardes jugent ce que le client a demandé (C5)", () => {
  /**
   * L'article offert porte tout ce qui le ferait refuser s'il était demandé : un
   * minimum, un multiple, une heure limite dépassée, « vendu seulement pendant une
   * opération ».
   */
  it("aucune ne voit la ligne ajoutée ; l'article demandé, lui, est refusé", async () => {
    await ctx.prisma.catalogItem.update({
      where: { sku: CIDER },
      data: {
        publicMinQuantity: 6,
        publicOrderMultiple: 6,
        orderLimitDaysBefore: 14,
        orderLimitTime: "10:00",
        operationOnly: true,
      },
    });
    await createOffer(ctx);
    const buyer = await customer(ctx);

    const placed = await order(ctx, buyer.id, { lines: [{ sku: GALETTE, quantity: 1 }] });
    expect(await linesOf(ctx, placed.id)).toEqual([`${GALETTE}×1`, `${CIDER}×1*`]);

    await ctx
      .asSub(buyer.sub)
      .post("/orders")
      .send(await body({ lines: [{ sku: CIDER, quantity: 1 }] }))
      .expect((response) => {
        expect(response.status).toBeGreaterThanOrEqual(400);
      });
  });
});

describe("la course à la dernière place (C5, C6)", () => {
  it("dix passations simultanées, une place : une gagne, neuf 409 sans trace", async () => {
    const offerId = await createOffer(ctx, { orderLimit: 1 });

    const outcomes = await race(RACERS);

    // Une commande composée APRÈS la première validée n'annonce plus de cadeau et
    // passe sans : seul un cadeau composé puis perdu refuse. Aucune n'en a deux.
    const refused = outcomes.filter((outcome) => outcome.status === 409);
    const placed = outcomes.filter((outcome) => outcome.status === 201);
    expect(refused.length + placed.length).toBe(RACERS);
    expect(refused.every((response) => codeOf(response) === ORDER_GIFT_EXHAUSTED)).toBe(true);
    expect(await ctx.prisma.order.count()).toBe(placed.length);
    expect(await giftedOrders(ctx)).toBe(1);
    expect(cards.provider.cancelled).toHaveLength(refused.length);
    expect(await ctx.prisma.orderIdempotency.count()).toBe(placed.length);
    expect((await offerView(ctx, offerId)).tally.remainingOrders).toBe(0);
  });

  /**
   * La même course, rendue certaine : le prestataire ne répond qu'une fois les dix
   * intentions demandées. Toutes ont donc annoncé un cadeau ; une seule l'écrit.
   */
  it("dix commandes composées avec le cadeau : exactement une passe, neuf 409", async () => {
    await createOffer(ctx, { orderLimit: 1 });
    cards.provider.gather(RACERS);

    const outcomes = await race(RACERS);

    const statuses = outcomes.map((outcome) => outcome.status).sort();
    expect(statuses).toEqual([201, ...Array<number>(RACERS - 1).fill(409)]);
    expect(await ctx.prisma.order.count()).toBe(1);
    expect(cards.provider.issued).toHaveLength(RACERS);
    expect(cards.provider.cancelled).toHaveLength(RACERS - 1);
    expect(await ctx.prisma.orderIdempotency.count()).toBe(1);
  });

  it("quatre cadeaux restants, deux commandes de trois : l'une les a, l'autre est refusée", async () => {
    const offerId = await createOffer(ctx, { maxGifts: 4 });
    cards.provider.gather(2);

    const outcomes = await race(2);

    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([201, 409]);
    expect((await offerView(ctx, offerId)).tally).toMatchObject({
      engagedGifts: 3,
      remainingGifts: 1,
    });
    // Repassée ensuite, la commande se compose sur ce qui reste, et le dit.
    const next = await order(ctx, (await customer(ctx)).id);
    expect(await linesOf(ctx, next.id)).toEqual([`${GALETTE}×3`, `${CIDER}×1*`]);
    expect((await offerView(ctx, offerId)).state).toBe("exhausted");
  });

  it("sans maximum, le nombre de pièces ne borne rien", async () => {
    const offerId = await createOffer(ctx, { orderLimit: 2 });

    await order(ctx, (await customer(ctx)).id, { lines: [{ sku: GALETTE, quantity: 40 }] });

    expect((await offerView(ctx, offerId)).tally).toMatchObject({
      engagedGifts: 40,
      remainingGifts: null,
      remainingOrders: 1,
    });
  });

  it("l'engagement seul, sur le verrou de l'offre : il ne dépend d'aucun autre verrou", async () => {
    const buyer = await customer(ctx);
    const placed = await order(ctx, buyer.id);
    await createOffer(ctx, { orderLimit: 1 });
    const gifts = ctx.app.get(OrderGifts);
    const at = new Date(Date.now());
    const gift = await gifts.propose(
      { lines: [{ sku: GALETTE, quantity: 1 }], clientele: "public", companyId: null, at },
      null,
    );
    if (gift === null) {
      throw new TypeError("la scène compose un cadeau");
    }

    const outcomes = await Promise.allSettled(
      Array.from({ length: RACERS }, (_, index) =>
        ctx.app.get(UnitOfWork).run(async () => {
          await gifts.hold(gift, at);
          await ctx.prisma.orderLine.create({
            data: {
              orderId: placed.id,
              sku: `CADEAU-${String(index)}`,
              productNameSnapshot: "Cidre",
              unitPriceMillicents: 0,
              quantity: 1,
              lineTotalCents: 0,
              giftOfferId: gift.offerId,
            },
          });
        }),
      ),
    );

    expect(outcomes.filter((outcome) => outcome.status === "fulfilled")).toHaveLength(1);
    for (const outcome of outcomes) {
      if (outcome.status === "rejected") {
        expect(outcome.reason).toBeInstanceOf(OrderGiftExhaustedError);
      }
    }
  });
});

describe("le cadeau vu n'est plus là (C6)", () => {
  it("409 avant toute intention ; le même panier, sous la même clé, passe sans lui", async () => {
    const offerId = await createOffer(ctx, { orderLimit: 1 });
    await order(ctx, (await customer(ctx)).id);
    const buyer = await customer(ctx);
    const payload = await body({ expectedGiftOfferId: offerId });
    cards.provider.issued.splice(0);

    const refused = await ctx.asSub(buyer.sub).post("/orders").send(payload).expect(409);

    expect(codeOf(refused)).toBe(ORDER_GIFT_EXHAUSTED);
    expect(cards.provider.issued).toEqual([]);
    expect(await ctx.prisma.order.count()).toBe(1);
    const { expectedGiftOfferId: _seen, ...without } = payload;
    const placed = jsonBody<PlacedOrderResponse>(
      await ctx.asSub(buyer.sub).post("/orders").send(without).expect(201),
    );
    expect(await linesOf(ctx, placed.id)).toEqual([`${GALETTE}×3`]);
  });

  it("moins de cadeaux que ce que l'écran a montré : 409 aussi", async () => {
    const offerId = await createOffer(ctx, { maxGifts: 2 });
    const buyer = await customer(ctx);

    const refused = await ctx
      .asSub(buyer.sub)
      .post("/orders")
      .send(await body({ expectedGiftOfferId: offerId, expectedGiftQuantity: 3 }))
      .expect(409);

    expect(codeOf(refused)).toBe(ORDER_GIFT_EXHAUSTED);
  });
});

describe("chaque chemin d'annulation rend la place, sans le savoir (C4)", () => {
  /** Une commande prend la seule place ; annulée, la suivante a son cadeau. */
  async function released(
    cancel: (held: PlacedTestOrder, sub: string) => Promise<void>,
    seed: { readonly placedAt?: Date; readonly forDay?: string } = {},
  ): Promise<void> {
    const offerId = await createOffer(ctx, { orderLimit: 1, startsAt: daysAgo(3) });
    const buyer = await customer(ctx);
    const held = await order(ctx, buyer.id, seed);
    expect((await offerView(ctx, offerId)).tally.remainingOrders).toBe(0);

    await cancel(held, buyer.sub);
    await ctx.drain();

    const { status } = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: held.id },
      select: { status: true },
    });
    expect(status).toBe(OrderStatus.cancelled);
    expect((await offerView(ctx, offerId)).tally).toMatchObject({
      engagedOrders: 0,
      engagedGifts: 0,
      remainingOrders: 1,
    });
    const next = await order(ctx, (await customer(ctx)).id);
    expect(await linesOf(ctx, next.id)).toContain(`${CIDER}×3*`);
  }

  it("l'abandon du règlement", async () => {
    await released(async ({ id }, sub) => {
      await ctx.asSub(sub).post(`/orders/${id}/abandon`).expect(204);
    });
  });

  it("l'expiration des commandes non réglées", async () => {
    await released(
      async () => {
        await ctx
          .http()
          .post("/admin/orders/unsettled-shop-orders/expire")
          .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
          .expect(200);
      },
      { placedAt: new Date(daysAgo(31 / MINUTES_PER_DAY)) },
    );
  });

  it("la clôture de la journée", async () => {
    const day = serviceDay(5);
    await released(
      async () => {
        await ctx.app.get(PendingSettlementSweep).sweep(ServiceDay.of(day));
      },
      { forDay: day },
    );
  });

  it("l'annulation d'une commande payée", async () => {
    await released(async (held, sub) => {
      await payByCard(ctx, held);
      await ctx.asSub(sub).post(`/orders/${held.id}/cancel`).send({}).expect(204);
    });
  });
});

describe("la modification (C8)", () => {
  type Form = "à part" | "parmi les lignes";
  const FORMS: readonly Form[] = ["à part", "parmi les lignes"];

  /** Une commande pro au compte, 3 galettes et 3 cidres : elle monte et descend librement. */
  async function proOrder(form: Form, over: Parameters<typeof createOffer>[1] = {}) {
    await staffOnly(ctx);
    const offerId = await createOffer(ctx, { audience: "pro", ...over });
    const buyer = await accountCustomer(ctx);
    const placed = await order(ctx, buyer.id, {
      companyId: buyer.companyId,
      settlement: "account",
      lines: [
        { sku: GALETTE, quantity: 3 },
        { sku: OTHER, quantity: 1 },
      ],
    });
    if (form === "parmi les lignes") {
      await amongLines(ctx, placed.id);
    }
    expect(await linesOf(ctx, placed.id)).toEqual([`${GALETTE}×3`, `${OTHER}×1`, `${CIDER}×3*`]);
    return { offerId, buyer, placed };
  }

  type Lines = readonly { readonly sku: string; readonly quantity: number }[];

  const byCustomer = (sub: string, orderId: string) => async (revision: number, lines: Lines) =>
    ctx
      .asSub(sub)
      .post(`/orders/${orderId}/revisions`)
      .send({ expectedRevision: revision, ...(await content(lines)) });
  const byStaff = (orderId: string) => async (revision: number, lines: Lines) =>
    staff()
      .post(`/admin/orders/${orderId}/revisions`)
      .send({ expectedRevision: revision, ...(await content(lines)) });

  /**
   * Une commande d'avant : un écran peut renvoyer la ligne offerte avec les autres, à
   * sa quantité ou à une autre. Elle est ignorée.
   */
  it.each(["client", "équipe"])(
    "%s : le cidre suit les galettes, quoi que l'écran en renvoie",
    async (who) => {
      const { buyer, placed } = await proOrder("parmi les lignes");
      const revise = who === "client" ? byCustomer(buyer.sub, placed.id) : byStaff(placed.id);
      const price = async () => (await moneyOf(ctx, placed.id)).totalCents;

      const down = await revise(0, [
        { sku: GALETTE, quantity: 2 },
        { sku: OTHER, quantity: 1 },
        { sku: CIDER, quantity: 3 },
      ]);
      expect(down.status).toBe(200);
      expect(await linesOf(ctx, placed.id)).toEqual([`${GALETTE}×2`, `${OTHER}×1`, `${CIDER}×2*`]);

      const before = await price();
      const typed = await revise(1, [
        { sku: GALETTE, quantity: 2 },
        { sku: OTHER, quantity: 2 },
        { sku: CIDER, quantity: 40 },
      ]);
      expect(typed.status).toBe(200);
      expect(await linesOf(ctx, placed.id)).toContain(`${CIDER}×2*`);
      expect(await price()).toBeLessThan(before + 400);

      const up = await revise(2, [
        { sku: GALETTE, quantity: 5 },
        { sku: OTHER, quantity: 2 },
      ]);
      expect(up.status).toBe(200);
      expect(await linesOf(ctx, placed.id)).toContain(`${CIDER}×5*`);

      const none = await revise(3, [
        { sku: OTHER, quantity: 2 },
        { sku: CIDER, quantity: 5 },
      ]);
      expect(none.status).toBe(200);
      expect(await linesOf(ctx, placed.id)).toEqual([`${OTHER}×2`]);

      const back = await revise(4, [
        { sku: GALETTE, quantity: 1 },
        { sku: OTHER, quantity: 2 },
      ]);
      expect(back.status).toBe(200);
      expect(await linesOf(ctx, placed.id)).toEqual([`${GALETTE}×1`, `${OTHER}×2`]);
    },
  );

  it("un particulier payé, une commande d'avant : le corps de son écran est admis, l'article masqué ne refuse rien", async () => {
    await createOffer(ctx);
    const buyer = await customer(ctx);
    const placed = await order(ctx, buyer.id);
    await amongLines(ctx, placed.id);
    await payByCard(ctx, placed);
    const { lines } = await detailOf(ctx, buyer.sub, placed.id);
    const sent = {
      ...(await content(
        lines.map((line) => ({
          sku: line.sku,
          quantity: line.sku === GALETTE ? 2 : line.quantity,
        })),
      )),
    };

    const quote = await ctx
      .asSub(buyer.sub)
      .post(`/orders/${placed.id}/revisions/quote`)
      .send(sent)
      .expect(200);
    expect(
      jsonBody<{ lines: { refusal: unknown }[] }>(quote).lines.every((l) => l.refusal === null),
    ).toBe(true);
    await ctx
      .asSub(buyer.sub)
      .post(`/orders/${placed.id}/revisions`)
      .send({ expectedRevision: 0, ...sent })
      .expect(200);

    expect(await linesOf(ctx, placed.id)).toEqual([`${GALETTE}×2`, `${CIDER}×2*`]);
  });

  it.each(FORMS)(
    "%s : une hausse est bornée par le maximum, sa place ne dépend plus du seuil",
    async (form) => {
      const { offerId, buyer, placed } = await proOrder(form, { orderLimit: 1, maxGifts: 4 });
      const revise = byCustomer(buyer.sub, placed.id);

      const up = await revise(0, [
        { sku: GALETTE, quantity: 9 },
        { sku: OTHER, quantity: 1 },
      ]);

      expect(up.status).toBe(200);
      expect(await linesOf(ctx, placed.id)).toContain(`${CIDER}×4*`);
      expect((await offerView(ctx, offerId)).tally).toMatchObject({
        engagedOrders: 1,
        engagedGifts: 4,
        remainingGifts: 0,
      });
    },
  );

  it.each(FORMS)(
    "%s : une hausse composée puis perdue sous le verrou, 409, rien ne bouge",
    async (form) => {
      const { offerId, buyer, placed } = await proOrder(form, { maxGifts: 6 });
      const other = await accountCustomer(ctx);
      const elsewhere = await order(ctx, other.id, {
        companyId: other.companyId,
        settlement: "account",
        lines: [{ sku: OTHER, quantity: 1 }],
      });
      let open: () => void = () => undefined;
      const opened = new Promise<void>((resolve) => {
        open = resolve;
      });
      // L'offre tenue par une transaction qui donne les trois derniers cadeaux.
      const taking = ctx.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`
          SELECT "id" FROM "public"."order_gift_offers" WHERE "id" = ${offerId} FOR UPDATE`;
          await opened;
          await tx.orderLine.updateMany({
            where: { orderId: elsewhere.id },
            data: { giftOfferId: offerId, quantity: 3, unitPriceMillicents: 0, lineTotalCents: 0 },
          });
        },
        { timeout: 60_000 },
      );
      const raising = byCustomer(buyer.sub, placed.id)(0, [
        { sku: GALETTE, quantity: 6 },
        { sku: OTHER, quantity: 1 },
      ]).then((response) => response);
      await untilBlocked(ctx, 1);
      open();
      await taking;

      const refused = await raising;
      expect(refused.status).toBe(409);
      expect(codeOf(refused)).toBe(ORDER_GIFT_EXHAUSTED);
      expect(await linesOf(ctx, placed.id)).toContain(`${CIDER}×3*`);
    },
  );
});

it("la base refuse une ligne offerte qui vaut quelque chose", async () => {
  const offerId = await createOffer(ctx);
  const placed = await order(ctx, (await customer(ctx)).id);

  await expect(
    ctx.prisma.orderLine.updateMany({
      where: { orderId: placed.id, sku: GALETTE },
      data: { giftOfferId: offerId },
    }),
  ).rejects.toThrow("order_lines_gift_is_free");
  await staff().put(`${GIFT_OFFERS}/${offerId}`).send(offerBody()).expect(204);
});
