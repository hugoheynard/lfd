/**
 * E2E d'**une seule bouteille, vendue et offerte**
 * (`documentation/promotions/plan-une-seule-bouteille.md`, § 4) : par la vraie passation,
 * un particulier à la carte et un pro au compte achètent l'article que l'offre donne.
 *
 * Le client paie ce qu'il a demandé, au centime ; le cadeau est à part, à sa valeur
 * d'entrée ; aucune statistique de vente ne le compte, sous aucune des deux formes.
 */
import { randomUUID } from "node:crypto";

import type { OrderRevisionEntryView } from "@lfd/backoffice-contracts";
import type { PlacedOrderResponse, ShopQuoteView } from "@lfd/contracts";

import { ProductNormStore } from "../src/lafoliecoffee/alerts/domain/ports/product-norm.store.js";
import { AccountOrderHistoryReader } from "../src/lafoliecoffee/alerts/domain/ports/order-history.reader.js";
import { ProductSalesReader } from "../src/lafoliecoffee/growth/domain/ports/product-sales.reader.js";
import { CoPurchaseReader } from "../src/lafoliecoffee/recommendations/domain/ports/co-purchase.reader.js";
import { PurchaseHistoryReader } from "../src/lafoliecoffee/recommendations/domain/ports/purchase-history.reader.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { cardProvidersOverride } from "./card-payments.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { stubAdminVerifier } from "./operations-at-commerce-scene.js";
import { pickupSite, type PlacedTestOrder } from "./order-factory.js";
import {
  accountCustomer,
  amongLines,
  apartGiftOf,
  createOffer,
  customer,
  detailOf,
  GALETTE,
  giftDecor,
  linesOf,
  moneyOf,
  offerView,
  OPERATION,
  order,
  OTHER,
  repriced,
  type TestCustomer,
} from "./order-gifts-scene.js";
import { OPERATIONS } from "./operations-at-commerce-scene.js";

/** La bouteille unique : en vente en ligne aux deux clientèles, et offerte. */
const BOTTLE = OTHER;
const BASKET = [
  { sku: GALETTE, quantity: 7 },
  { sku: BOTTLE, quantity: 1 },
];
const RACERS = 10;

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      cardProvidersOverride("pi_bottle"),
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await giftDecor(ctx);
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);
const offerBottle = (audience: "pro" | "public" | "both" = "both", orderLimit = 500) =>
  createOffer(ctx, { itemSku: BOTTLE, audience, orderLimit });

/** Une commande de cet acheteur, par le bus de la vraie passation. */
function placed(
  buyer: TestCustomer & { readonly companyId?: string },
  lines = BASKET,
): Promise<PlacedTestOrder> {
  return order(ctx, buyer.id, {
    lines,
    ...(buyer.companyId === undefined ? {} : { companyId: buyer.companyId, settlement: "account" }),
  });
}

async function quoteOf(sub: string | null, lines: typeof BASKET): Promise<ShopQuoteView> {
  const sent = { lines, fulfillment: null };
  return jsonBody<ShopQuoteView>(
    sub === null
      ? await ctx.http().post("/shop/quote").send(sent).expect(200)
      : await ctx.asSub(sub).post("/shop/quote/mine").send(sent).expect(200),
  );
}

describe("7 galettes et 1 cidre payé : 7 offerts, 1 payé", () => {
  it("🔴 un particulier à la carte : le devis, la commande et l'argent du même panier sans offre", async () => {
    const plain = await placed(await customer(ctx));
    const offerId = await offerBottle("public");
    const buyer = await customer(ctx);

    const quote = await quoteOf(null, BASKET);
    const gifted = jsonBody<PlacedOrderResponse>(
      await ctx
        .asSub(buyer.sub)
        .post("/orders")
        .send({
          idempotencyKey: randomUUID(),
          salesTerms: null,
          fulfillmentMethod: "pickup",
          requestedWindow: { start: "07:00", end: "08:00" },
          pickupAddressId: await pickupSite(ctx.prisma),
          requestedDeliveryDate: serviceDay(),
          note: "",
          lines: BASKET,
          expectedGiftOfferId: offerId,
          expectedGiftQuantity: 7,
        })
        .expect(201),
    );

    expect(await linesOf(ctx, gifted.id)).toEqual([`${GALETTE}×7`, `${BOTTLE}×1`, `${BOTTLE}×7*`]);
    const money = await moneyOf(ctx, gifted.id);
    expect(money).toEqual(await moneyOf(ctx, plain.id));
    expect(gifted.payment?.amountCents).toBe(money.totalCents);
    // La valeur : ce que la bouteille payée coûte, hors taxe et à l'étiquette.
    const paid = money.lines.find((line) => line.sku === BOTTLE);
    const label = await ctx.prisma.orderLine.findFirstOrThrow({
      where: { orderId: gifted.id, sku: BOTTLE },
    });
    const value = {
      valueMillicents: paid?.unitPriceMillicents,
      valueTtcCents: label.unitPriceTtcCents,
    };
    expect(await apartGiftOf(ctx, gifted.id)).toEqual({ sku: BOTTLE, quantity: 7, ...value });
    // Le devis dit la même chose, à part et pour les écrans en ligne.
    const served = {
      sku: BOTTLE,
      quantity: 7,
      unitValueMillicents: value.valueMillicents,
      unitValueTtcCents: value.valueTtcCents,
    };
    expect(quote.gifts).toMatchObject([served]);
    expect(quote.totalCents).toBe(money.totalCents);
    expect(quote.lines.filter((line) => line.gift)).toMatchObject([
      { sku: BOTTLE, quantity: 7, lineTotalCents: 0 },
    ]);
    const view = await detailOf(ctx, buyer.sub, gifted.id);
    expect(view.gifts).toMatchObject([served]);
    expect((await offerView(ctx, offerId)).tally).toMatchObject({
      engagedOrders: 1,
      engagedGifts: 7,
    });
  });

  it("🔴 un pro au compte : la valeur est son prix hors taxe, sans étiquette", async () => {
    const buyer = await accountCustomer(ctx);
    const plain = await placed(buyer);
    await offerBottle("pro");

    const gifted = await placed(buyer);

    const money = await moneyOf(ctx, gifted.id);
    expect(money).toEqual(await moneyOf(ctx, plain.id));
    expect(await apartGiftOf(ctx, gifted.id)).toEqual({
      sku: BOTTLE,
      quantity: 7,
      valueMillicents: money.lines.find((line) => line.sku === BOTTLE)?.unitPriceMillicents,
      valueTtcCents: null,
    });
    const [quoted] = (await quoteOf(buyer.sub, BASKET)).gifts ?? [];
    expect(quoted).toMatchObject({ quantity: 7, unitValueTtcCents: null });
    expect(quoted?.unitValueMillicents).toBeGreaterThan(0);
  });

  it("un cidre payé n'ouvre droit à rien, même dans l'opération", async () => {
    await staff()
      .put(`${OPERATIONS}/${OPERATION}/selection`)
      .send({ skus: [GALETTE, BOTTLE] })
      .expect(200);
    await offerBottle("public");

    const alone = await placed(await customer(ctx), [{ sku: BOTTLE, quantity: 6 }]);
    const mixed = await placed(await customer(ctx), [
      { sku: GALETTE, quantity: 1 },
      { sku: BOTTLE, quantity: 6 },
    ]);

    expect(await linesOf(ctx, alone.id)).toEqual([`${BOTTLE}×6`]);
    expect(await linesOf(ctx, mixed.id)).toEqual([`${GALETTE}×1`, `${BOTTLE}×6`, `${BOTTLE}×1*`]);
  });
});

it("🔴 dix passations simultanées pour une place : un cadeau, neuf 409 sans commande", async () => {
  await offerBottle("public", 1);
  const buyers = await Promise.all(Array.from({ length: RACERS }, () => customer(ctx)));
  const { totalCents } = await quoteOf(null, BASKET);
  const pickupAddressId = await pickupSite(ctx.prisma);

  const responses = await Promise.all(
    buyers.map((buyer) =>
      ctx
        .asSub(buyer.sub)
        .post("/orders")
        .send({
          idempotencyKey: randomUUID(),
          salesTerms: null,
          fulfillmentMethod: "pickup",
          requestedWindow: { start: "07:00", end: "08:00" },
          pickupAddressId,
          requestedDeliveryDate: serviceDay(),
          note: "",
          lines: BASKET,
          expectedTotalCents: totalCents,
        }),
    ),
  );

  const placements = responses.filter((response) => response.status === 201);
  const refused = responses.filter((response) => response.status === 409);
  expect(placements.length + refused.length).toBe(RACERS);
  expect(await ctx.prisma.orderGift.count()).toBe(1);
  expect(await ctx.prisma.order.count()).toBe(placements.length);
});

it("🔴 un prix changé après la commande ne change pas sa valeur, même modifiée", async () => {
  await offerBottle("pro");
  const buyer = await accountCustomer(ctx);
  const gifted = await placed(buyer);
  const before = await apartGiftOf(ctx, gifted.id);

  await repriced(ctx, BOTTLE, 999_000);
  expect(await apartGiftOf(ctx, gifted.id)).toEqual(before);
  await staff()
    .post(`/admin/orders/${gifted.id}/revisions`)
    .send({
      expectedRevision: 0,
      fulfillmentMethod: "pickup",
      pickupAddressId: await pickupSite(ctx.prisma),
      requestedWindow: { start: "07:00", end: "08:00" },
      requestedDeliveryDate: serviceDay(),
      note: "",
      lines: [
        { sku: GALETTE, quantity: 5 },
        { sku: BOTTLE, quantity: 1 },
      ],
    })
    .expect(200);

  expect(await apartGiftOf(ctx, gifted.id)).toEqual({ ...before, quantity: 5 });
});

describe.each(["à part", "parmi les lignes"] as const)("un cadeau rangé %s", (form) => {
  /** Un pro au compte : sa commande compte dès la passation. Le cadeau n'est pas payé. */
  async function givenOnly() {
    await offerBottle("pro");
    const buyer = await accountCustomer(ctx);
    const gifted = await placed(buyer, [{ sku: GALETTE, quantity: 7 }]);
    if (form === "parmi les lignes") {
      await amongLines(ctx, gifted.id);
    }
    expect(await linesOf(ctx, gifted.id)).toEqual([`${GALETTE}×7`, `${BOTTLE}×7*`]);
    return { buyer, gifted };
  }

  it("🔴 n'est dans aucune statistique de vente, ni habitude, ni achat associé, ni norme", async () => {
    const { buyer } = await givenOnly();
    const since = daysAgo(3).slice(0, 10);
    const span = { from: since, to: serviceDay(1) };
    const sales = ctx.app.get(ProductSalesReader, { strict: false });
    const skus = (rows: readonly { readonly sku: string }[]) => rows.map((row) => row.sku);

    const tallies = await sales.productTallies(
      { current: span, previous: { from: daysAgo(9).slice(0, 10), to: daysAgo(4).slice(0, 10) } },
      null,
    );
    expect(skus(tallies)).toEqual([GALETTE]);
    expect(skus(await sales.clientsTallies(span, null))).toEqual([GALETTE]);
    expect(await sales.soldBefore(serviceDay(1), null)).toEqual([GALETTE]);
    expect(
      skus(
        await ctx.app
          .get(PurchaseHistoryReader, { strict: false })
          .ofCompany({ companyId: buyer.companyId, since }),
      ),
    ).toEqual([GALETTE]);
    expect(
      await ctx.app
        .get(CoPurchaseReader, { strict: false })
        .pairs({ anchors: [GALETTE], audience: "pro", since, minClients: 1, limit: 10 }),
    ).toEqual([]);
    const now = new Date(Date.now());
    expect(
      skus(await ctx.app.get(ProductNormStore, { strict: false }).compute({ windowDays: 30, now })),
    ).toEqual([GALETTE]);
    const history = await ctx.app.get(AccountOrderHistoryReader, { strict: false }).read({
      companyId: buyer.companyId,
      evaluatedOrder: null,
      skus: [GALETTE, BOTTLE],
      ancestors: new Map(),
      windowDays: 30,
      now,
      maxOrdersPerSku: 5,
    });
    expect([...history.everOrdered]).toEqual([GALETTE]);
  });

  it("l'historique d'une modification dit quelle ligne était offerte", async () => {
    const { gifted } = await givenOnly();
    await staff()
      .post(`/admin/orders/${gifted.id}/revisions`)
      .send({
        expectedRevision: 0,
        fulfillmentMethod: "pickup",
        pickupAddressId: await pickupSite(ctx.prisma),
        requestedWindow: { start: "07:00", end: "08:00" },
        requestedDeliveryDate: serviceDay(),
        note: "",
        lines: [{ sku: GALETTE, quantity: 3 }],
      })
      .expect(200);

    const [entry] = jsonBody<readonly OrderRevisionEntryView[]>(
      await staff().get(`/admin/orders/${gifted.id}/revisions`).expect(200),
    );
    expect(entry?.replaced?.lines.map((line) => [line.sku, line.quantity, line.gift])).toEqual([
      [GALETTE, 7, undefined],
      [BOTTLE, 7, true],
    ]);
    expect(await linesOf(ctx, gifted.id)).toEqual([`${GALETTE}×3`, `${BOTTLE}×3*`]);
  });
});
